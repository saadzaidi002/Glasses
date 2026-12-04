---
title: Memory Glasses
emoji: 👓
colorFrom: blue
colorTo: gray
sdk: gradio
sdk_version: 6.33.0
python_version: "3.12"
app_file: app.py
---

# AI Memory Glasses

Glasses upload one photo a minute. An OWL-ViT model in this Space finds everyday objects, the app
stores **text only**, drops the image, and deletes records after 48 hours.

Set these under **Settings > Variables and secrets** as **secrets**: `DEVICE_KEY`, `APP_PASSWORD`,
`SESSION_SECRET`. Open the app on its direct `https://<owner>-<space>.hf.space` address to log in.

Records are lost when the Space restarts, and a free Space can sleep when unused.
The camera also records bystanders: use it only with consent. This is not a medical device.
