# Two-Axis Solar Tracker Dynamic Validation

[PID_Dynamic_Validation.slx](PID_Dynamic_Validation.slx) compares the measured X- and Y-axis angles with two predictions of the tracker's response to the same setpoint. Each axis has a continuous-time model of the motor and panel dynamics and a linearized transfer-function model. Each model runs in its own PID feedback loop.

## Reading the comparison

Open the model in Simulink. At the top level, the scopes `X-Axis Response Comparison1` and `Y-Axis Response Comparison` show the following signals in degrees. The saved recordings use the same channel order.

| Channel | Signal | Meaning |
| --- | --- | --- |
| 1 | Continuous-time response | Panel angle predicted by the motor's electrical and mechanical equations. |
| 2 | Measured angle | Panel angle measured by the encoder and received from the tracker. |
| 3 | Setpoint | Commanded angle received from the tracker and used as the reference for both models. |
| 4 | Linearized response | Angle predicted using the `Linearized model_X` or `Linearized model_Y` transfer-function block. |

## Viewing the recorded responses

[Axis_X.mat](Axis_X.mat) and [Axis_Y.mat](Axis_Y.mat) contain the recorded MATLAB timeseries `ejeX` and `ejeY`, respectively. To compare the four traces offline, open this folder in MATLAB and run the example below for the X axis. For the Y axis, use `Axis_Y.mat` and `ejeY`.

```matlab
record = load('Axis_X.mat', 'ejeX');
response = record.ejeX;
plot(response.Time, response.Data)
xlabel('Time (s)')
ylabel('Angle (deg)')
legend('Continuous-time response', 'Measured angle (encoder)', ...
       'Setpoint', 'Linearized response', 'Location', 'best')
grid on
```

## Running a live comparison

The model was saved in MATLAB R2025b and uses serial blocks from Instrument Control Toolbox. Connect the tracker and select its port in both `Serial Configuration` and `Serial Receive`. The saved settings use `COM3` at 115200 baud.

The two `To File` blocks, `X-Axis Experimental and Simulation Data` and `Y-Axis Experimental and Simulation Data`, contain absolute paths from the acquisition computer. Set their filenames to local outputs such as `live_x.mat` and `live_y.mat` before running. Select **Run** and open the two comparison scopes to view the live responses.
