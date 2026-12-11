# ESP32 Firmware for the Two-Axis Solar Tracker

The ESP32 runs an independent position PID controller for each axis. It reads the encoder angles, receives angular setpoints from the browser, and streams the measured angles and setpoints to Simulink over USB. The nominal control period is 10 ms. Both axes use the same gains and maintain separate controller states.

## Build and upload

1. Open this folder as a PlatformIO project. The `simulink` environment targets the `esp32dev` board and declares the WebSockets library. Use an Arduino-ESP32 3.x core that provides the `ledcAttach` PWM function. [PlatformIO configuration](platformio.ini) · [Espressif LEDC migration guide](https://docs.espressif.com/projects/arduino-esp32/en/latest/migration_guides/2.x_to_3.0.html#ledc)
2. Set `sta_ssid` and `sta_pass` for the Wi-Fi network in the firmware source. The `ejes` array in the same file defines the sensor direction and angle offset for each axis. [Firmware source](src/Main_Simulink.cpp)
3. Connect the ESP32 over USB and run the following commands from this folder.

```sh
pio run -e simulink
pio run -e simulink -t upload
pio device monitor -b 115200
```

## Connect the tracker

Each encoder uses address `0x36` on its own I²C bus. The pin numbers below are ESP32 GPIOs.

| Axis | Encoder SDA | Encoder SCL | Motor PWM | Motor IN1 | Motor IN2 |
| --- | --- | --- | --- | --- | --- |
| X | 21 | 22 | 25 | 26 | 27 |
| Y | 18 | 19 | 14 | 12 | 13 |

At startup, the firmware waits for valid readings from both encoders, joins Wi-Fi, and prints its IP address over USB. Open the browser interface on the same network and enter that address. The interface connects over WebSocket port 81. [Tracker web interface](../web_interface/index.html)

The browser sends `SP,x,y` with both setpoints in degrees, each from 0 inclusive to 360 exclusive. A valid setpoint enables control. While control is enabled, another setpoint or a `PING` refreshes the 800 ms timeout. A `STOP` command, an invalid encoder reading, or an expired timeout stops both motors and resets the controllers.

## Record a run in Simulink

Close the serial monitor to release the USB port, then select that port in the Simulink validation model at 115200 baud. Every 50 ms, the firmware sends a 17-byte frame consisting of the header byte `0x5A` (ASCII `Z`) followed by four little-endian 32-bit floats. Their order is measured X angle, measured Y angle, X setpoint, and Y setpoint, all in degrees. The browser receives a separate text message, `DATA,x,y,t`, with both measured angles and elapsed time in seconds. [Frame definition](include/simulink_telemetry.h) · [Simulink validation guide](../simulink_system_dynamics/README.md)
