#ifndef SIMULINK_TELEMETRY_H
#define SIMULINK_TELEMETRY_H

#include <stdint.h>
#include <string.h>

/* ESP32: float IEEE-754 de 32 bits, little-endian. Sin terminador. */
typedef char SimulinkFloatDebeTener4Bytes[(sizeof(float) == 4) ? 1 : -1];

enum { SIMULINK_PAYLOAD_BYTES = 16, SIMULINK_FRAME_BYTES = 17 };

static inline void construirTramaSimulink(uint8_t trama[SIMULINK_FRAME_BYTES],
                                         float anguloX, float anguloY,
                                         float setpointX, float setpointY)
{
  float datos[4];
  datos[0] = anguloX;
  datos[1] = anguloY;
  datos[2] = setpointX;
  datos[3] = setpointY;
  trama[0] = (uint8_t)'Z';
  memcpy(trama + 1, datos, sizeof(datos));
}

#endif
