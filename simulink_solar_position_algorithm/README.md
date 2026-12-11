# Solar Position and Two-Axis Tracker Simulation

This folder combines solar position calculations, tracker kinematics, and 3D visualization. It supports tracking simulations in Simulink and manual exploration of the panel orientation in MATLAB.

## Folder Contents

| File or folder | Description |
|---|---|
| `Dual_Axis_Tracker.slx` | Simulink model with solar calculations, inverse kinematics, manual input selection, and animation. Saved in MATLAB R2026a. |
| `Panel_Tracker.m` | Interactive kinematic visualization using Denavit–Hartenberg parameters and controls for motors X and Y. |
| `RectAnim.m` | `matlab.System` class that animates the tracker from Simulink and displays the solar direction, incident rays, and panel normal. |
| `Support.stl` | Fixed support geometry. |
| `Axis_1.stl` | First moving axis geometry. |
| `Axis_2.stl` | Second axis and panel geometry. |
| `rvctools/` | Robotics Toolbox and associated tools used by `Panel_Tracker.m`. |

## Requirements

- MATLAB R2026a and Simulink for the `.slx` model.
- MATLAB's `stlread` function with `triangulation` output to load the geometry.
- For `Panel_Tracker.m`, the `Link` and `SerialLink` classes from Robotics Toolbox. If they are not available on the MATLAB path, the script runs `rvctools/startup_rvc.m` automatically.

## Simulation in Simulink

1. Set `simulink_solar_position_algorithm` as the current working folder in MATLAB. If prompted to change folders, select **Change Folder**. If you do not change folders and this folder is not on the MATLAB search path, Simulink will not find `RectAnim.m` and the simulation will fail. You do not need to run `RectAnim.m`: Simulink loads this class automatically when simulating the model. Keep the STL files in the same folder for the animation.

2. Open the model:

   ```matlab
   open_system('Dual_Axis_Tracker.slx')
   ```

3. Inside the `SPA_Algorithm` subsystem, review the date, location, and atmospheric condition constants. The saved configuration is:

   | Parameter | Value |
   |---|---|
   | Date | November 20, 2026 |
   | Time zone | UTC−5 |
   | Latitude | −16.4090° |
   | Longitude | −71.5375° |
   | Elevation | 2335 m |
   | Pressure | 779 hPa |
   | Temperature | 17.9 °C |
   | `Delta_T` | 69 s |

   If you change the latitude, also update the constant feeding the inverse kinematics `Latitude` input; the model stores these two values separately.

4. Use `Manual Switch` to select the time input from the simulation clock or the `Hour`, `Minute`, and `Second` controls. The time generator interprets the clock value as decimal hours: `12.5` represents 12:30.
5. Use `Manual Switch1` and `Manual Switch2` to select the calculated motor references or the manual inputs `Mx` and `My`.
6. Click **Run** and observe the animation and the `Position`, `Position XY`, and `Error` scopes. The saved stop time is `inf`; stop execution with **Stop**. To simulate one day using the simulation clock, you can set the stop time to `24`.

The solar calculation uses an implementation based on SPA with a reduced set of astronomical terms. It calculates azimuth, zenith, incidence, day length, sunrise, and sunset. The model also converts motor angles into surface orientation and wraps angles to the interval [−180°, 180°).

The inverse kinematics limits automatic references to **84°–150° for X** and **50°–145° for Y**. Outside daylight hours or when the Sun is below the horizon, it calculates a resting orientation based on latitude. The manual controls allow exploration of other angles and do not apply these inverse kinematics limits.

## Manual Exploration in MATLAB

From this folder, run:

```matlab
Panel_Tracker
```

A figure opens with the STL parts and controls for X and Y over a range of 0° to 180°. The initial position is X = 90°, Y = 90°, with the panel horizontal. The title shows the motor angles and incidence relative to a fixed vertical solar direction; this script does not calculate the daily solar path.

## Visualization Conventions

- The geographic coordinate system uses **+X north, +Y west, and +Z up**.
- Dimensions are shown in centimeters; STL meshes are converted from millimeters using a scale factor of 0.1.
- The first axis is 60 cm above the ground, and the axis separation is 4.5 cm.
- In the kinematic chain, the first joint corresponds to motor Y and the second to motor X. `RectAnim` receives X first and then Y, followed by solar azimuth and zenith, all in degrees.
- In `RectAnim`, the Sun marker indicates a direction, and its distance is illustrative. The incidence angle is calculated between that direction and the front-facing panel normal.

