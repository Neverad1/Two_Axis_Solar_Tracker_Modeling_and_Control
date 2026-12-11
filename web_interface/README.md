# Web Interface

This folder contains the web interface for operating and monitoring the two-axis solar tracker. It allows users to send angular setpoints to the ESP32, view sensor measurements, and record solar tracking results. PID control runs on the ESP32; the web page calculates and sends the setpoints.

## Folder Contents

| File | Description |
|---|---|
| `index.html` | Main page with controls, indicators, and visualization areas. |
| `script.js` | Solar calculations, ESP32 communication, visualization, and data recording. |
| `style.css` | Component styling and layout. |

## Requirements

- A web browser, with all three files kept together in this folder.
- An ESP32 running the project firmware, connected to the same network as the device displaying the page, to operate the tracker and receive measurements.
- An Internet connection to retrieve temperature and pressure from the weather service.

## Operation

- **Manual control:** enter the angular setpoints for motors X and Y and send them using **SEND SETPOINT**. The adjustment mode allows setpoints to be changed in small increments.
- **Solar tracking:** **AUTO SOLAR TRACKING** calculates setpoints from the solar position and mechanism kinematics, taking mechanical limits and the nighttime stow position into account.
- **Visualization:** displays motor setpoints and measurements, solar and panel azimuth and zenith, the incidence angle, and a 3D orientation diagram.
- **Data recording:** stores samples in the browser while connected and actively sending setpoints. **DOWNLOAD CSV** downloads the records as `Solar_Tracker_Data.csv` to the browser's configured download location.

## Usage

Open `index.html` in the browser. Before operating the tracker, verify that the interface values match the project configuration:

| Parameter | Value |
|---|---|
| Latitude | −16.4090° |
| Longitude | −71.5375° |
| Elevation | 2335 m |
| Time zone | UTC−5 |
| Motor X minimum limit | 84° |
| Motor X maximum limit | 150° |
| Motor Y minimum limit | 50° |
| Motor Y maximum limit | 145° |

Enter the ESP32 IP address and click **CONNECT**. Communication uses WebSocket on port 81. Once the configuration has been verified, use manual control or enable **AUTO SOLAR TRACKING**.

Click **STOP** to stop the motors and **DOWNLOAD CSV** to save the records. **RESET DATA** deletes the data recorded in the browser.
