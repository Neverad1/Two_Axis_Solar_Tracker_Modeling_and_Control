# Two-Axis Solar Tracker Modeling and Control

Versión en español

This repository provides tools for modeling, simulation, implementation, and experimental analysis of a two-axis solar tracker. It includes a linearized system model, PID tuning, panel motion and solar tracking simulations in Simulink, ESP32-based control, a web interface, and measurement analysis.

## Requirements

- **MATLAB R2026a and Simulink**, with Control System Toolbox and Optimization Toolbox.
- For the interactive `Panel_Tracker.m` visualization, Peter Corke's Robotics Toolbox, included in `simulink_solar_position_algorithm/rvctools`.
- PlatformIO or Arduino IDE for the ESP32 firmware, with the WebSockets library.
- A web browser for the control and monitoring interface.

## Repository Contents

| Folder | Description |
|---|---|
| `cad_design` | Mechanical design of the tracker. |
| `data_analysis` | Main database and experimental solar tracking results. |
| `esp32_firmware` | Local PID control and telemetry. |
| `pid_computational_optimization` | Computational PID tuning. |
| `simulink_solar_position_algorithm` | Solar tracking simulation and 3D tracker visualization. |
| `simulink_system_dynamics` | Dynamic response simulation and validation. |
| `web_interface` | Manual control, solar tracking, and CSV export. |
| `xy_axis_measurements` | X- and Y-axis response analysis. |

Each folder contains a README describing its components and their role within the project. It explains how the scripts or models work, the requirements and configuration needed to use them, and their input data and generated results. Refer to the README in the corresponding folder before running its files.
