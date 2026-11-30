// ESP32: control local; web = consignas; USB = registro Simulink.
#include <Arduino.h>
#include <WiFi.h>
#include <WebSocketsServer.h>
#include <Wire.h>
#include <math.h>
#include "simulink_telemetry.h"
// Declaraciones para el preprocesador de Arduino IDE.
struct EstadoPID;
struct Eje;
int pidDiscreto(EstadoPID &estado, double referencia, double angulo);
bool leerSensor(Eje &e);
void mover(Eje &e, int mando);

const char* sta_ssid = "WIFI-FIPS";
const char* sta_pass = "WifiFips";
// PID discreto de posicion para X e Y.
constexpr uint32_t CONTROL_MS = 10;
constexpr double TS = CONTROL_MS / 1000.0;
// Kp [V/grado], Ki [V/(grado*s)] y Kd [V*s/grado].
constexpr double KP = 5.00, KI = 0.02, KD = 0.05;
constexpr double V_MAX = 12.0;
constexpr int PWM_MAX = 255;

struct EstadoPID {
  double integral = 0.0;
  double errorAnterior = 0.0;
};

int pidDiscreto(EstadoPID &estado, double referencia, double angulo) {
  const double error = referencia - angulo;
  const double u = KP * error + estado.integral + KD * (error - estado.errorAnterior) / TS;

  // Actualizar I para la siguiente muestra si no agrava la saturacion.
  if (!((u >= V_MAX && error > 0) || (u <= -V_MAX && error < 0))) {
    estado.integral += KI * TS * error;
  }
  estado.errorAnterior = error;
  const double limitado = fmin(V_MAX, fmax(-V_MAX, u));
  return static_cast<int>(lround(limitado * PWM_MAX / V_MAX));
}

constexpr uint32_t TELEMETRIA_MS = 50, TIMEOUT_MS = 800;
constexpr uint32_t MOSTRAR_IP_MS = 30000, INTERVALO_IP_MS = 1000;

TwoWire busX(0), busY(1);
WebSocketsServer webSocket(81);
struct Eje {
  TwoWire *bus;
  uint8_t pwm, in1, in2;
  float signoSensor, offset;
  EstadoPID control{};
  float angulo = NAN, referencia = 0;
  bool valido = false;
};
Eje ejes[2] = {
  {&busX,25,26,27,-1,74.443f},
  {&busY,14,12,13,+1,9.580f}
};
bool habilitado = false;
uint32_t ultimoComando = 0, ultimoControl = 0, ultimaTrama = 0, inicio = 0;
uint32_t ultimaIP = 0;
bool mostrandoIP = true;

float normalizar(float a) {
  a = fmodf(a,360.0f);
  return a < 0 ? a+360.0f : a;
}

bool leerSensor(Eje &e) {
  TwoWire &b = *e.bus;
  b.beginTransmission(0x36); b.write(0x0C);
  if (b.endTransmission(false) != 0 || b.requestFrom(uint8_t(0x36),uint8_t(2)) != 2) {
    e.valido = false; e.angulo = NAN; return false;
  }
  uint16_t raw = (uint16_t(b.read()) << 8) | b.read();
  float grados = normalizar(360.0f - (raw & 0x0FFF)*0.087890625f);
  e.angulo = normalizar(e.signoSensor*grados + e.offset);
  return e.valido = true;
}

void mover(Eje &e, int mando) {
  const int pwm = constrain(abs(mando),0,PWM_MAX);
  ledcWrite(e.pwm,0);
  digitalWrite(e.in1,pwm && mando > 0 ? HIGH : LOW);
  digitalWrite(e.in2,pwm && mando < 0 ? HIGH : LOW);
  ledcWrite(e.pwm,pwm);
}

void reiniciarControl() {
  for (auto &e : ejes) e.control = {};
}

void detener() {
  habilitado = false;
  for (auto &e : ejes) mover(e,0);
  reiniciarControl();
}

void procesarComando(String msg) {
  msg.trim();
  if (msg.equalsIgnoreCase("STOP")) { detener(); return; }
  if (msg.equalsIgnoreCase("PING")) {
    if (habilitado) ultimoComando = millis();
    return;
  }
  float x,y; char extra;
  if (sscanf(msg.c_str(),"SP,%f,%f%c",&x,&y,&extra) != 2) return;
  if (!isfinite(x) || !isfinite(y) || x < 0 || x >= 360 || y < 0 || y >= 360) return;
  if (!ejes[0].valido || !ejes[1].valido) { detener(); return; }
  if (!habilitado) reiniciarControl();
  ejes[0].referencia = x; ejes[1].referencia = y;
  ultimoComando = millis(); habilitado = true;
}

void eventoWeb(uint8_t, WStype_t tipo, uint8_t *datos, size_t longitud) {
  if (tipo != WStype_TEXT) return;
  String msg; msg.concat(reinterpret_cast<const char *>(datos),longitud);
  procesarComando(msg);
}

void transmitir() {
  const float x=ejes[0].angulo, y=ejes[1].angulo;
  char texto[96];
  snprintf(texto,sizeof(texto),"DATA,%.3f,%.3f,%.3f",x,y,(millis()-inicio)/1000.0f);
  webSocket.broadcastTXT(texto);
  // Durante el anuncio de IP, reservar el USB para texto legible.
  if (mostrandoIP) return;
  uint8_t trama[SIMULINK_FRAME_BYTES];
  construirTramaSimulink(trama,x,y,ejes[0].referencia,ejes[1].referencia);
  Serial.write(trama,sizeof(trama)); // Z + 16 bytes: angulos X,Y; consignas X,Y.
}

void setup() {
  Serial.begin(115200); delay(300);
  bool pwmOK = true;
  for (auto &e : ejes) {
    pinMode(e.in1,OUTPUT); pinMode(e.in2,OUTPUT);
    digitalWrite(e.in1,LOW); digitalWrite(e.in2,LOW);
    bool ok = ledcAttach(e.pwm,20000,8); pwmOK = pwmOK && ok;
  }
  if (!pwmOK) { while (true) delay(1000); }
  detener();
  busX.begin(21,22,100000); busY.begin(18,19,100000);
  for (auto &e : ejes) {
    while (!leerSensor(e)) delay(200);
    e.referencia = e.angulo;
  }
  reiniciarControl();
  WiFi.mode(WIFI_STA); WiFi.begin(sta_ssid,sta_pass);
  while (WiFi.status() != WL_CONNECTED) delay(500);
  Serial.print("IP del ESP32: "); Serial.println(WiFi.localIP()); Serial.flush();
  webSocket.begin(); webSocket.onEvent(eventoWeb);
  inicio = ultimoComando = ultimoControl = ultimaTrama = ultimaIP = millis();
}

void loop() {
  for (auto &e : ejes) leerSensor(e);
  webSocket.loop();
  uint32_t ahora = millis();
  // Repetir la IP durante 30 s sin detener el control ni el WebSocket.
  if (mostrandoIP) {
    if (ahora-inicio >= MOSTRAR_IP_MS) {
      mostrandoIP = false;
    } else if (ahora-ultimaIP >= INTERVALO_IP_MS) {
      ultimaIP = ahora;
      Serial.print("IP del ESP32: "); Serial.println(WiFi.localIP());
    }
  }
  if (habilitado && (!ejes[0].valido || !ejes[1].valido || ahora-ultimoComando > TIMEOUT_MS))
    detener();
  if (ahora-ultimoControl >= CONTROL_MS) {
    ultimoControl = ahora;
    if (habilitado) {
      for (auto &e : ejes) {
        mover(e,pidDiscreto(e.control,e.referencia,e.angulo));
      }
    }
  }
  if (ahora-ultimaTrama >= TELEMETRIA_MS) {
    ultimaTrama = ahora;
    transmitir();
  }
}
