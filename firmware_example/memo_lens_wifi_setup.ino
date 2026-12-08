/*
  Memo Lens - firmware for Seeed XIAO ESP32-S3 Sense, with Wi-Fi setup from a phone
  -------------------------------------------------------------------------------
  No Wi-Fi name or password in this code. The first time (or whenever the saved Wi-Fi cannot be reached)
  the glasses open their own Wi-Fi network:

      Network:   MemoLens-Setup
      Password:  memolens123          (AP_PASSWORD below)

  Join it from a phone. The setup page opens by itself; if not, open http://192.168.4.1 in the browser.
  Pick your home Wi-Fi, type its password and press Save. The glasses restart, join that Wi-Fi and start
  sending photos. Open https://memo-lens.vercel.app to see them.

  To change the Wi-Fi later: hold the BOOT button for 3 seconds while the glasses are running
  (or within 4 seconds after switching them on). The saved Wi-Fi is forgotten and MemoLens-Setup
  appears again. The setup network also appears by itself when the saved Wi-Fi cannot be reached.

  Every cycle: read battery -> take one photo -> connect Wi-Fi -> POST the JPEG to the website.

  Upload contract (website side):
    POST SERVER_URL            Content-Type: image/jpeg, body = raw JPEG bytes (640x480)
    X-Device-Key: <DEVICE_KEY> shared secret, must match the server
    X-Battery-mV: <int>        battery voltage in millivolts (0-600 = not connected)

  Wiring for battery level and charging (two 100k resistors each):
    Battery:   BAT+ pad -> 100k -> A0 (D0) -> 100k -> GND      (reads the battery voltage)
    Charging:  5V pin   -> 100k -> D1       -> 100k -> GND      (5V is only there while USB is plugged in)
    Put the on/off switch between the battery's red wire and the BAT+ pad, and connect the battery
    divider on the BAT+ pad side, so nothing drains the battery while the switch is off.

  Arduino IDE settings:
    Board: XIAO_ESP32S3 | PSRAM: OPI PSRAM | USB CDC On Boot: Enabled | Upload speed: 921600

  Camera note: this unit's sensor outputs broken JPEG (FB-OVF errors), but RGB565 works fine.
  So the camera captures RGB565 and the ESP32 converts it to JPEG in software (frame2jpg).
*/

#include "esp_camera.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include "esp_sleep.h"

// ---------- Settings ----------
const char* SERVER_URL  = "https://smsaad001-memory-glasses.hf.space/upload";
const char* DEVICE_KEY  = "PUT_DEVICE_KEY_HERE";   // must match the server's device key
const char* AP_NAME     = "MemoLens-Setup";         // the glasses' own Wi-Fi network during setup
const char* AP_PASSWORD = "memolens123";            // at least 8 characters; "" makes the setup network open
const bool  TEST_MODE   = true;          // true = stay awake, one cycle every 5 s; false = deep sleep between cycles
const uint64_t SLEEP_SECONDS = 60;       // time between photos when TEST_MODE = false
const int   WARMUP_FRAMES = 5;           // frames discarded before the real photo (auto exposure settling)
const int   JPEG_QUALITY  = 80;          // software JPEG quality (1-100)
const unsigned long PORTAL_MINUTES = 5;  // setup network stays open this long when a saved Wi-Fi fails
const int   BOOT_BUTTON = 0;             // BOOT button on the XIAO ESP32-S3 (GPIO0)
const int   USB_SENSE_PIN = D1;          // 5V pin -> 100k -> D1 -> 100k -> GND; set to -1 if not wired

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

// ---------- Saved Wi-Fi (kept in flash, survives power off) ----------
Preferences prefs;
String savedSsid, savedPass;
int wifiFailures = 0;

void loadWifi() {
  prefs.begin("wifi", true);
  savedSsid = prefs.getString("ssid", "");
  savedPass = prefs.getString("pass", "");
  prefs.end();
}

void saveWifi(const String& ssid, const String& pass) {
  prefs.begin("wifi", false);
  prefs.putString("ssid", ssid);
  prefs.putString("pass", pass);
  prefs.putString("failed", "");
  prefs.end();
}

void forgetWifi() {
  prefs.begin("wifi", false);
  prefs.clear();
  prefs.end();
  savedSsid = "";
  savedPass = "";
}

// Remembers that the saved network did not connect, so the setup page can say so.
void markFailed() {
  prefs.begin("wifi", false);
  prefs.putString("failed", savedSsid);
  prefs.end();
}

String lastFailed() {
  prefs.begin("wifi", true);
  String s = prefs.getString("failed", "");
  prefs.end();
  return s;
}

bool connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return true;
  if (savedSsid.length() == 0) return false;
  WiFi.mode(WIFI_STA);
  WiFi.begin(savedSsid.c_str(), savedPass.c_str());
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 10000) delay(200);
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("WiFi OK  \"%s\"  IP: %s  RSSI: %d dBm\n", savedSsid.c_str(),
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
    return true;
  }
  Serial.printf("WiFi FAILED for \"%s\" (2.4 GHz network? password?)\n", savedSsid.c_str());
  return false;
}

// ---------- BOOT button: hold 3 s to forget the Wi-Fi ----------
bool bootHeld(unsigned long ms) {
  if (digitalRead(BOOT_BUTTON) != LOW) return false;
  unsigned long t0 = millis();
  while (digitalRead(BOOT_BUTTON) == LOW) {
    if (millis() - t0 >= ms) return true;
    delay(20);
  }
  return false;
}

// ---------- Setup network and page ----------
WebServer server(80);
DNSServer dns;
String networkList;   // <button> per nearby network, built once when the setup network opens

String htmlEscape(const String& s) {
  String out;
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '&') out += "&amp;";
    else if (c == '<') out += "&lt;";
    else if (c == '>') out += "&gt;";
    else if (c == '"') out += "&quot;";
    else if (c == '\'') out += "&#39;";
    else out += c;
  }
  return out;
}

void scanNetworks() {
  networkList = "";
  int n = WiFi.scanNetworks();
  Serial.printf("Found %d Wi-Fi networks\n", n);
  String seen = "\n";
  for (int i = 0; i < n && i < 20; i++) {
    String ssid = WiFi.SSID(i);
    if (ssid.length() == 0 || seen.indexOf("\n" + ssid + "\n") >= 0) continue;   // hidden or repeated
    seen += ssid + "\n";
    int rssi = WiFi.RSSI(i);
    const char* bars = rssi > -60 ? "Strong" : rssi > -72 ? "Good" : "Weak";
    bool locked = WiFi.encryptionType(i) != WIFI_AUTH_OPEN;
    String e = htmlEscape(ssid);
    networkList += "<button type=button class=net data-ssid=\"" + e + "\"><b>" + e + "</b><span>" +
                   bars + (locked ? " &middot; locked" : " &middot; open") + "</span></button>";
  }
  WiFi.scanDelete();
  if (networkList.length() == 0) networkList = "<p class=muted>No networks found. Type the name below.</p>";
}

const char PAGE_HEAD[] PROGMEM = R"HTML(<!doctype html><html lang=en><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1"><title>Memo Lens setup</title><style>
body{margin:0;background:#f6f4ee;color:#17211e;font:18px/1.5 system-ui,sans-serif}
main{max-width:460px;margin:0 auto;padding:24px 18px 40px}
h1{font-size:1.6rem;margin:.2em 0}.brand{color:#0d5c4e;font-weight:700}
.muted{color:#47544f;font-size:.95rem}.err{background:#fde8e8;color:#9b1c1c;padding:12px 14px;border-radius:12px;font-weight:600}
.nets{display:grid;gap:8px;margin:12px 0 22px}
.net{display:flex;justify-content:space-between;gap:10px;width:100%;padding:14px;border:2px solid #cfd4cc;border-radius:12px;background:#fff;font:inherit;text-align:left;color:inherit}
.net span{color:#47544f;font-size:.85rem;white-space:nowrap}.net.on{border-color:#0d5c4e;background:#e3efea}
label{display:block;font-weight:700;margin:14px 0 6px}
input[type=text],input[type=password]{box-sizing:border-box;width:100%;min-height:52px;padding:10px 14px;border:2px solid #17211e;border-radius:12px;font:inherit;background:#fff}
.show{display:flex;align-items:center;gap:8px;margin-top:8px;font-weight:400}
.go{width:100%;min-height:54px;margin-top:22px;border:0;border-radius:12px;background:#0d5c4e;color:#fff;font:inherit;font-weight:700}
</style></head><body><main><p class=brand>&#9675;&#9675; Memo Lens</p>)HTML";

const char PAGE_SCRIPT[] PROGMEM = R"HTML(<script>
document.querySelectorAll('.net').forEach(function(b){b.onclick=function(){
document.querySelectorAll('.net').forEach(function(x){x.classList.remove('on')});b.classList.add('on');
document.getElementById('s').value=b.dataset.ssid;document.getElementById('p').focus()}});
document.getElementById('sh').onchange=function(){document.getElementById('p').type=this.checked?'text':'password'};
</script></main></body></html>)HTML";

void sendSetupPage() {
  String failed = lastFailed();
  String html = FPSTR(PAGE_HEAD);
  html += "<h1>Connect the glasses to Wi-Fi</h1>";
  if (failed.length()) {
    html += "<p class=err>Could not join &ldquo;" + htmlEscape(failed) +
            "&rdquo;. Check the password, and that it is a 2.4 GHz network.</p>";
  }
  html += "<p class=muted>Pick your home Wi-Fi and type its password. The glasses remember it.</p>";
  html += "<div class=nets>" + networkList + "</div>";
  html += "<form method=post action=/save>"
          "<label for=s>Wi-Fi name</label><input id=s name=ssid type=text required maxlength=32 autocomplete=off>"
          "<label for=p>Password</label><input id=p name=pass type=password maxlength=64>"
          "<label class=show><input id=sh type=checkbox> Show password</label>"
          "<button class=go type=submit>Save and connect</button></form>";
  html += FPSTR(PAGE_SCRIPT);
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "text/html", html);
}

bool portalSaved = false;

void handleSave() {
  String ssid = server.arg("ssid");
  String pass = server.arg("pass");
  ssid.trim();
  if (ssid.length() == 0 || ssid.length() > 32 || pass.length() > 64 || (pass.length() > 0 && pass.length() < 8)) {
    server.send(400, "text/html", String(FPSTR(PAGE_HEAD)) +
                "<h1>Please check</h1><p>The Wi-Fi name is needed, and a password must be 8 to 64 characters."
                "</p><p><a href=/>Go back</a></p></main></body></html>");
    return;
  }
  saveWifi(ssid, pass);
  String html = FPSTR(PAGE_HEAD);
  html += "<h1>Saved</h1><p>The glasses are restarting and will join &ldquo;" + htmlEscape(ssid) + "&rdquo;.</p>"
          "<p>Reconnect this phone to your normal Wi-Fi, then open "
          "<b>memo-lens.vercel.app</b>. The first photo arrives in about a minute.</p>"
          "<p class=muted>If the password was wrong, the MemoLens-Setup network comes back so you can try again.</p>"
          "</main></body></html>";
  server.send(200, "text/html", html);
  portalSaved = true;
}

// Phones check these addresses to find out whether a network has internet; answering with a redirect
// to our page makes them open the setup page by themselves.
void handleCaptive() {
  server.sendHeader("Location", "http://192.168.4.1/", true);
  server.send(302, "text/plain", "");
}

// Opens the setup network. timeoutMs = 0 waits until Wi-Fi is saved. Restarts after a save.
void runPortal(unsigned long timeoutMs) {
  Serial.println("---- Wi-Fi setup ----");
  WiFi.disconnect(true);
  WiFi.mode(WIFI_AP_STA);
  scanNetworks();
  IPAddress apIp(192, 168, 4, 1);
  WiFi.softAPConfig(apIp, apIp, IPAddress(255, 255, 255, 0));
  if (strlen(AP_PASSWORD) >= 8) WiFi.softAP(AP_NAME, AP_PASSWORD);
  else WiFi.softAP(AP_NAME);
  dns.start(53, "*", apIp);

  server.on("/", HTTP_GET, sendSetupPage);
  server.on("/save", HTTP_POST, handleSave);
  server.on("/generate_204", handleCaptive);          // Android
  server.on("/hotspot-detect.html", handleCaptive);   // iPhone
  server.on("/connecttest.txt", handleCaptive);       // Windows
  server.onNotFound(handleCaptive);
  server.begin();

  Serial.printf("Join Wi-Fi \"%s\" (password: %s) and open http://192.168.4.1\n",
                AP_NAME, strlen(AP_PASSWORD) >= 8 ? AP_PASSWORD : "none");
  unsigned long t0 = millis();
  while (!portalSaved && (timeoutMs == 0 || millis() - t0 < timeoutMs)) {
    dns.processNextRequest();
    server.handleClient();
    delay(5);
  }
  if (portalSaved) {
    delay(2000);   // let the "Saved" page reach the phone
    Serial.println("Wi-Fi saved, restarting");
  } else {
    Serial.println("Setup time is up, restarting to try the saved Wi-Fi again");
  }
  server.stop();
  dns.stop();
  WiFi.softAPdisconnect(true);
  ESP.restart();
}

// 1 while USB power is plugged in (that is when the battery charges), 0 on battery, -1 = not wired.
int usbPowerHeader() {
  if (USB_SENSE_PIN < 0) return -1;
  return analogReadMilliVolts(USB_SENSE_PIN) > 1500 ? 1 : 0;   // about 2500 mV with USB, 0 without
}

// POST the JPEG; returns the HTTP status code (negative = connection error)
// The connection to the server stays open between photos (keep-alive), so the slow secure
// handshake happens once instead of before every photo.
WiFiClientSecure secureClient;
WiFiClient plainClient;
HTTPClient http;

int uploadPhoto(const uint8_t* jpg, size_t jlen, int batteryMv) {
  bool ok;
  http.setReuse(true);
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
  int usb = usbPowerHeader();
  if (usb >= 0) http.addHeader("X-USB-Power", String(usb));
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
  int usb = usbPowerHeader();
  if (usb >= 0) Serial.printf("USB power: %s\n", usb ? "plugged in (charging)" : "no");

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

  // 3) Wi-Fi + upload (one retry). Three Wi-Fi failures in a row open the setup network.
  if (connectWifi()) {
    wifiFailures = 0;
    int code = uploadPhoto(jpg, jlen, mv);
    if (code != 200) {
      secureClient.stop();   // start a fresh connection for the retry
      plainClient.stop();
      Serial.printf("Upload failed (HTTP %d), retrying once...\n", code);
      delay(2000);
      code = uploadPhoto(jpg, jlen, mv);
    }
    Serial.printf("Upload HTTP code: %d\n", code);
  } else {
    wifiFailures++;
  }
  free(jpg);   // the image only ever lived in memory
}

void setup() {
  Serial.begin(115200);
  pinMode(BOOT_BUTTON, INPUT_PULLUP);
  unsigned long t0 = millis();
  while (!Serial && millis() - t0 < 1000) delay(10);

  Serial.println("=== Memo Lens start ===");
  loadWifi();

  // Press and hold BOOT for 3 s within 4 s of start-up to forget the Wi-Fi.
  // (Do not hold it while plugging in or pressing RESET: that starts the upload mode instead.)
  Serial.println("Hold BOOT for 3 s now to change the Wi-Fi...");
  for (unsigned long t1 = millis(); millis() - t1 < 4000;) {
    if (bootHeld(3000)) {
      Serial.println("BOOT held: forgetting saved Wi-Fi");
      forgetWifi();
      break;
    }
    delay(20);
  }
  if (savedSsid.length() == 0) {
    Serial.println("No Wi-Fi saved yet");
    runPortal(0);   // waits for a phone to save one, then restarts
  }

  // Saved Wi-Fi not around (new place, router or hotspot off)? Open the setup network right away
  // instead of after three failed photo cycles.
  if (!connectWifi()) {
    markFailed();
    runPortal(PORTAL_MINUTES * 60000UL);   // restarts afterwards and tries the saved Wi-Fi again
  }

  if (!psramFound()) Serial.println("PSRAM not found: set Tools > PSRAM > OPI PSRAM");
  cameraReady = initCamera();
  if (cameraReady) Serial.println("Camera OK");

  if (!TEST_MODE) {
    if (!connectWifi()) {
      markFailed();
      esp_camera_deinit();
      runPortal(PORTAL_MINUTES * 60000UL);   // restarts afterwards
    }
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
  if (bootHeld(3000)) {
    Serial.println("BOOT held: forgetting saved Wi-Fi");
    forgetWifi();
    esp_camera_deinit();
    runPortal(0);
  }
  if (!TEST_MODE) return;
  if (wifiFailures >= 3) {
    markFailed();
    esp_camera_deinit();
    runPortal(PORTAL_MINUTES * 60000UL);
  }
  if (cameraReady) {
    doCycle();
    // wait 5 s between photos, but keep watching the BOOT button
    for (int i = 0; i < 50; i++) {
      if (digitalRead(BOOT_BUTTON) == LOW) break;
      delay(100);
    }
  } else {
    Serial.println("Camera NOT ready. Retrying init in 3 s...");
    esp_camera_deinit();
    delay(3000);
    cameraReady = initCamera();
    if (cameraReady) Serial.println("Camera OK");
  }
}
