# Two-Axis Solar Tracker CAD Assembly

[Solar_Tracker.stp](Solar_Tracker.stp) contains the mechanical assembly of the two-axis solar tracker, exported from Autodesk Inventor 2025 in STEP AP214 format. The assembly shows how the solar panel, support frame, linear actuators, angle sensors, and control electronics fit together.

## Inspect the assembly

Open the STEP file in a CAD application that supports STEP assemblies. If the importer offers an assembly hierarchy option, enable it. Expand the top-level `Solar Tracker` assembly and use the component names below to locate individual parts.

| What to inspect | Names in the assembly tree |
| --- | --- |
| Solar panel and photovoltaic cell | `Panel_Solar_Grande`, `Celda_Grande v1` |
| Support frame and bearings | `PERFIL DE ACERO INOX v6`, `KFL08 v1`, `KP08` |
| Linear actuators | `Actuador_Lineal_A`, `Actuador_Lineal_B`, `Salida_Actuador` |
| Angular position sensing | `AS5600_magnetic_encoder`, `Soporte_AS5600`, `Soporte_Iman` |
| Control board and mounting base | `PCB_Esp32_Solar`, `Base_PCB` |
