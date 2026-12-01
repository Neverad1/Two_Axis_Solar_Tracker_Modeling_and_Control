# Two-Axis Solar Tracker Modeling and Control

This repository provides tools for modeling, simulation, implementation, and experimental analysis of a two-axis solar tracker. It includes DC motor identification, a linearized system model, PID tuning, panel motion and solar tracking simulations in Simulink, ESP32-based control, a web interface, and measurement analysis.

## Requirements

- **MATLAB R2026a and Simulink**, with Control System Toolbox and Optimization Toolbox.
- PlatformIO or Arduino IDE for the ESP32 firmware, with the WebSockets library.
- A web browser for the control and monitoring interface.

## Repository Contents

| Folder | Description |
|---|---|
| `cad_design` | Mechanical design of the tracker. |
| `dynamic_model_parameter_estimation` | DC motor model and parameter estimation. |
| `linearized_model` | Linearized system model. |
| `pid_computational_optimization` | Computational PID tuning. |
| `simulink_system_dynamics` | Dynamic response simulation and validation. |
| `simulink_solar_position_algorithm` | Panel solar tracking simulation in Simulink and 3D animation using STL geometry. |
| `esp32_firmware` | Local PID control and telemetry. |
| `web_interface` | Manual control, solar tracking, and CSV export. |
| `xy_axis_measurements` | X- and Y-axis response analysis. |
| `daily_solar_tracking_data` | Experimental data and daily solar tracking plots. |

## Execution and Analysis

Use the components according to the stage of the study. Run the scripts and models in **MATLAB R2026a**, with the corresponding folder set as the current working directory.

- **Motor identification:** run `Parametros_Motor.m` before `Regresion_Modelo.m` in `dynamic_model_parameter_estimation`. The `MotorModelo6v.slx` and `ValidaModelo.slx` models support the motor study.
- **Linearized model:** open `linearized_model/Model_Linealizado.slx` to examine the linearized system model.
- **PID tuning and validation:** run `pid_computational_optimization/pid_computational_optimization.m` to search for controller gains. Use `simulink_system_dynamics/PID_Dynamic_Validation.slx` for dynamic validation.
- **Panel simulation and solar tracking:** open `simulink_solar_position_algorithm/Dual_Axis_Tracker.slx`. The `RectAnim.m` class and the STL files in that folder provide a 3D visualization of tracker motion.
- **Implementation and web interface:** configure the Wi-Fi credentials and upload the firmware in `esp32_firmware` to the ESP32. Open `web_interface/index.html` and enter the ESP32 IP address from a device on the same network to use manual or solar tracking mode, monitor angles, and export CSV data.
- **Axis responses:** run `xy_axis_measurements/leer_ejes.m` with `Eje_X.mat` and `Eje_Y.mat` in the same folder, or adjust their paths at the beginning of the script, to compare references, measurements, and simulations.
- **Daily tracking:** run `daily_solar_tracking_data/Graficas.m` to generate motor response, azimuth, zenith, incidence angle, and 3D orientation plots. Select the input CSV file and analysis interval at the beginning of the script.
