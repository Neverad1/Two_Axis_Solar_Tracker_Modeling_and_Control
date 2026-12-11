# Two-Axis Solar Tracker Response Measurements

This supplement contains the setpoints, encoder measurements, and simulation traces used to compare the X- and Y-axis angular responses of the solar tracker.

## Publication figures

| Figure | Vector PDF | 600 dpi PNG |
| --- | --- | --- |
| X- and Y-axis responses | [PDF](publication_figures/run_001/xy_axis_response.pdf) | [PNG](publication_figures/run_001/xy_axis_response.png) |
| X-axis response | [PDF](publication_figures/run_001/x_axis_response.pdf) | [PNG](publication_figures/run_001/x_axis_response.png) |
| Y-axis response | [PDF](publication_figures/run_001/y_axis_response.pdf) | [PNG](publication_figures/run_001/y_axis_response.png) |

## Data

| File | Axis | MATLAB variable |
| --- | --- | --- |
| [`Axis_X.mat`](Axis_X.mat) | X | `ejeX` |
| [`Axis_Y.mat`](Axis_Y.mat) | Y | `ejeY` |

Each MAT file contains a MATLAB `timeseries` with 6,718 samples from 0 to 138.15 s. The `Time` property contains the sample times in seconds. The columns of `Data` contain angles in degrees, in the following order.

| Column | Signal |
| --- | --- |
| 1 | Continuous simulation |
| 2 | Measured angle (encoder) |
| 3 | Setpoint |
| 4 | Model response |

The figures use the 3,493 samples from 75.00 to 138.15 s on each axis. The time in each figure is measured from the first displayed sample, so the displayed interval runs from 0 to 63.15 s.

## Reproduce the figures

Open this folder in MATLAB and run the following command in the Command Window.

```matlab
plot_axis_responses
```

The script reads both MAT files and writes the three figures to a new numbered folder under `publication_figures/`, such as `run_002`. MATLAB R2025b was used to verify the export.
