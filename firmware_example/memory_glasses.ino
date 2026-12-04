/*
  AI Memory Glasses - firmware for Seeed XIAO ESP32-S3 Sense
  ----------------------------------------------------------
  Every cycle: read battery -> take one photo -> connect Wi-Fi -> POST the JPEG to the website -> deep sleep.

  Upload contract (website side):
    POST SERVER_URL            e.g. https://your-site.example/upload
    Content-Type: image/jpeg   body = raw JPEG bytes (about 15-40 KB, 640x480)
    X-Device-Key: <DEVICE_KEY> shared secret, must match the server
    X-Battery-mV: <int>        battery voltage in millivolts (0-600 = not connected)
    Expected reply: HTTP 200 on success.

  Arduino IDE settings:
    Board: XIAO_ESP32S3 | PSRAM: OPI PSRAM | USB CDC On Boot: Enabled | Upload speed: 921600

  Camera note: this unit's sensor outputs broken JPEG (FB-OVF errors), but RGB565 works fine.
  So the camera captures RGB565 and the ESP32 converts it to JPEG in software (frame2jpg).
  The image comes out rotated 90 degrees; fix later with ROTATE_NOTE once the mounting angle is final.
*/

#include "esp_camera.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "esp_sleep.h"

// ---------- Settings ----------
const char* WIFI_SSID  = "your-wifi-name";
const char* WIFI_PASS  = "your-wifi-password";
const char* SERVER_URL = "";            // empty = test only (no upload)
const char* DEVICE_KEY = "change-me";   // must match the server's device key
const bool  TEST_MODE  = true;          // true = stay awake, one cycle every 10 s; false = deep sleep between cycles
const uint64_t SLEEP_SECONDS = 60;      // time between photos when TEST_MODE = false
const int   WARMUP_FRAMES = 5;          // frames discarded before the real photo (auto exposure settling)
const int   JPEG_QUALITY  = 80;         // software JPEG quality (1-100)

// ---------- Camera pins (XIAO ESP32-S3 Sense) ----------
#define PWDN_GPIO_NUM  -1
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM  10
#define SIOD_GPIO_NUM  40
#define SIOC_GPIO_NUM  39
#define Y9_GPIO_NUM    48
#define Y8_GPIO_NUM    11
#define Y7_GPIO_NUM    12
#define Y6_GPIO_NUM    14
#define Y5_GPIO_NUM    16
#define Y4_GPIO_NUM    18
#define Y3_GPIO_NUM    17
#define Y2_GPIO_NUM    15
#define VSYNC_GPIO_NUM 38
#define HREF_GPIO_NUM  47
#define PCLK_GPIO_NUM  13

bool cameraReady = false;

// Sensor tuning: lowers exposure a little to avoid colour blobs around bright lights
void tuneSensor() {
  sensor_t* s = esp_camera_sensor_get();
  if (!s) return;
  Serial.printf("Sensor PID: 0x%04x (0x2642=OV2640, 0x3660=OV3660, 0x5640=OV5640)\n", s->id.PID);
  s->set_whitebal(s, 1);
  s->set_awb_gain(s, 1);
  s->set_exposure_ctrl(s, 1);
  s->set_aec2(s, 1);
  s->set_ae_level(s, -2);     // range -2..2; raise toward 0 if photos look too dark
  s->set_gain_ctrl(s, 1);
  s->set_gainceiling(s, GAINCEILING_2X);
  s->set_brightness(s, -1);
  s->set_lenc(s, 1);
  s->set_dcw(s, 1);
  s->set_bpc(s, 1);
  s->set_wpc(s, 1);
  delay(500);
}

bool tryCamera(framesize_t size, camera_fb_location_t loc, const char* label) {
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer   = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 10000000;
  config.frame_size = size;
  config.pixel_format = PIXFORMAT_RGB565;
  config.grab_mode = CAMERA_GRAB_WHEN_EMPTY;
  config.fb_location = loc;
  config.jpeg_quality = 15;
  config.fb_count = 1;

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera try [%s] FAILED: 0x%x\n", label, err);
    esp_camera_deinit();
    return false;
  }
  Serial.printf("Camera try [%s] OK\n", label);
  tuneSensor();
  return true;
}

// Tries VGA in PSRAM first, then falls back to smaller / DRAM modes
bool initCamera() {
  Serial.printf("PSRAM found: %s, size: %u, free: %u\n",
                psramFound() ? "YES" : "NO",
                (unsigned)ESP.getPsramSize(), (unsigned)ESP.getFreePsram());
  if (tryCamera(FRAMESIZE_VGA,  CAMERA_FB_IN_PSRAM, "RGB565 VGA"))  return true;
  if (tryCamera(FRAMESIZE_QVGA, CAMERA_FB_IN_PSRAM, "RGB565 QVGA")) return true;
  if (tryCamera(FRAMESIZE_QVGA, CAMERA_FB_IN_DRAM,  "RGB565 QVGA DRAM")) return true;
  Serial.println("Camera init FAILED in all modes");
  return false;
}

// Battery voltage in mV. External divider 100k/100k on A0 (D0) => Vbat = 2 x pin voltage
int readBatteryMv() {
  uint32_t sum = 0;
  for (int i = 0; i < 16; i++) { sum += analogReadMilliVolts(A0); delay(2); }
  return (sum / 16) * 2;
}

bool connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return true;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) delay(200);
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("WiFi OK  IP: %s  RSSI: %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
    return true;
  }
  Serial.println("WiFi FAILED (2.4 GHz network? name/password?)");
  return false;
}

// POST the JPEG; returns the HTTP status code (negative = connection error)
int uploadPhoto(const uint8_t* jpg, size_t jlen, int batteryMv) {
  HTTPClient http;
  WiFiClientSecure secureClient;
  WiFiClient plainClient;
  bool ok;
  if (String(SERVER_URL).startsWith("https")) {
    secureClient.setInsecure();   // TODO: pin the server certificate before real use
    ok = http.begin(secureClient, SERVER_URL);
  } else {
    ok = http.begin(plainClient, SERVER_URL);
  }
  if (!ok) { Serial.println("HTTP begin FAILED"); return -1; }
  http.setTimeout(20000);
  http.addHeader("Content-Type", "image/jpeg");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  http.addHeader("X-Battery-mV", String(batteryMv));
  int code = http.POST((uint8_t*)jpg, jlen);
  http.end();
  return code;
}

void doCycle() {
  Serial.println("---- new cycle ----");

  // 1) Battery (read before Wi-Fi starts, ADC is cleaner)
  int mv = readBatteryMv();
  if (mv < 600) Serial.println("Battery: not connected (divider missing?)");
  else Serial.printf("Battery: %d mV\n", mv);

  // 2) Photo: throw away a few frames so auto exposure can settle
  for (int i = 0; i < WARMUP_FRAMES; i++) {
    camera_fb_t* tmp = esp_camera_fb_get();
    if (tmp) esp_camera_fb_return(tmp);
    delay(100);
  }
  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) { Serial.println("Capture FAILED"); return; }
  uint8_t* jpg = nullptr;
  size_t jlen = 0;
  int w = fb->width, h = fb->height;
  bool conv = frame2jpg(fb, JPEG_QUALITY, &jpg, &jlen);   // RGB565 -> JPEG in software
  esp_camera_fb_return(fb);
  if (!conv || !jpg) { Serial.println("JPEG convert FAILED"); return; }
  Serial.printf("Photo OK: %u bytes JPEG (%dx%d)\n", (unsigned)jlen, w, h);

  // 3) Wi-Fi + upload (one retry)
  if (connectWifi()) {
    if (strlen(SERVER_URL) == 0) {
      Serial.println("SERVER_URL empty: upload skipped (test mode)");
    } else {
      int code = uploadPhoto(jpg, jlen, mv);
      if (code != 200) {
        Serial.printf("Upload failed (HTTP %d), retrying once...\n", code);
        delay(2000);
        code = uploadPhoto(jpg, jlen, mv);
      }
      Serial.printf("Upload HTTP code: %d\n", code);
    }
  }
  free(jpg);   // the image only ever lived in memory
}

void setup() {
  Serial.begin(115200);
  unsigned long t0 = millis();
  while (!Serial && millis() - t0 < 3000) delay(10);

  Serial.println("=== Memory glasses start ===");
  if (!psramFound()) Serial.println("PSRAM not found: set Tools > PSRAM > OPI PSRAM");
  cameraReady = initCamera();
  if (cameraReady) Serial.println("Camera OK");

  if (!TEST_MODE) {
    if (cameraReady) doCycle();
    esp_camera_deinit();
    WiFi.disconnect(true);
    Serial.printf("Deep sleep %llu s\n", SLEEP_SECONDS);
    Serial.flush();
    esp_sleep_enable_timer_wakeup(SLEEP_SECONDS * 1000000ULL);
    esp_deep_sleep_start();
  }
}

void loop() {
  if (!TEST_MODE) return;
  if (cameraReady) {
    doCycle();
    delay(10000);
  } else {
    Serial.println("Camera NOT ready. Retrying init in 3 s...");
    esp_camera_deinit();
    delay(3000);
    cameraReady = initCamera();
    if (cameraReady) Serial.println("Camera OK");
  }
}
