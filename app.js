// ============================================================================
// MAQUIPRO · MÓDULO CONTRATISTAS (VOZ + MEDIAPIPE HANDS + BOTONES)
// Conserva el diseño HTML/CSS sin modificar aspectos visuales.
// Todas las acciones son simuladas: nunca controles maquinaria real.
// ============================================================================

// Importamos desde CDN el cargador de tareas WASM y el detector de manos de MediaPipe.
// Requiere que app.js se cargue como módulo ES (<script type="module" src="app.js">).
import {
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

// Helper corto para obtener elementos del DOM por su id.
const $ = (id) => document.getElementById(id);

// Lista en memoria donde se acumulan las acciones simuladas ejecutadas.
let tasks = [];

// Muestra un mensaje flotante temporal (toast) en la parte inferior de la pantalla.
function notify(message) {
  const toast = $("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  // Se oculta automáticamente tras 2,4 segundos para no saturar la interfaz.
  setTimeout(() => toast.classList.remove("show"), 2400);
}

// Actualiza el contador y la lista visible de tareas registradas en #taskList.
function renderTasks() {
  $("taskCount").textContent = `${tasks.length} tareas`;
  const list = $("taskList");
  list.innerHTML = "";

  // Si todavía no hay registros, muestra el mensaje inicial orientativo.
  if (!tasks.length) {
    list.innerHTML = '<p class="hint">Todavía no hay tareas registradas.</p>';
    return;
  }

  // Crea una fila por cada tarea registrada con su origen y hora local.
  tasks.forEach((t) => {
    const row = document.createElement("div");
    row.className = "taskrow";
    row.textContent = t;
    list.appendChild(row);
  });
}

// Punto único de ejecución (Parte C): centraliza acciones desde "Botón", "Voz" o "Gesto".
function executeAction(action, source = "Interfaz") {
  // Lista blanca de acciones permitidas para evitar órdenes inválidas o inesperadas.
  const allowed = [
    "Abrir puerta",
    "Cerrar puerta",
    "Iniciar carga",
    "Pausar operación",
    "Detener equipos",
      "Confirmar tarea",
    "Cancelar acción",
  ];

  if (!allowed.includes(action)) {
    notify("Acción no válida");
    return;
  }

  // Registra la acción con el canal de entrada ("Voz", "Gesto" o "Botón") y la hora.
  tasks.push(`${action} · ${source} · ${new Date().toLocaleTimeString("es-ES")}`);
  renderTasks();
  notify(`Acción registrada: ${action}`);
}

// Conecta cada botón manual del panel con executeAction(..., "Botón").
document.querySelectorAll("[data-action]").forEach((b) =>
  b.addEventListener("click", () => executeAction(b.dataset.action, "Botón"))
);

// Gestiona el cambio de pestañas entre "Control por voz" y "Control por gestos".
document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => {
    // Marca la pestaña activa y muestra únicamente su panel correspondiente.
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".modepanel").forEach((p) => p.classList.remove("active"));
    $(tab.dataset.tab === "voice" ? "voicePanel" : "handsPanel").classList.add("active");

    // Privacidad y rendimiento (Parte D): si el usuario abandona la pestaña de gestos
    // mientras la cámara está encendida, se detiene automáticamente.
    if (tab.dataset.tab !== "hands" && cameraActive) {
      stopCamera();
    }
  })
);

// ============================================================================
// PARTE A · RECONOCIMIENTO DE VOZ (Web Speech API)
// ============================================================================

// Comprueba compatibilidad entre el estándar SpeechRecognition y el prefijo webkit.
const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

let recognition = null;
let isListening = false;

// Sincroniza el estado visual del botón del micrófono, el texto principal y el panel lateral.
function setVoiceUI(statusText, stateSideText, listening = false) {
  isListening = listening;
  $("voiceStatus").textContent = statusText;
  $("stateVoice").textContent = stateSideText;
  $("micBtn").classList.toggle("listening", listening);
}

// Normaliza la transcripción (minúsculas y sin espacios duplicados) y la traduce a una acción.
function mapVoiceCommand(rawText) {
  const text = rawText.toLowerCase().trim().replace(/\s+/g, " ");
  if (!text) return null;

  if (text.includes("abrir puerta")) return "Abrir puerta";
  if (text.includes("cerrar puerta")) return "Cerrar puerta";
  if (text.includes("iniciar carga")) return "Iniciar carga";
  if (
    text.includes("pausar operación") ||
    text.includes("pausar operacion") ||
    text === "pausar"
  ) {
    return "Pausar operación";
  }
  if (
    text.includes("detener máquina") ||
    text.includes("detener maquina") ||
    text.includes("detener equipos")
  ) {
    return "Detener equipos";
  }
  if (text.includes("confirmar tarea")) return "Confirmar tarea";

  // Si no coincide con ningún comando previsto, devuelve null para no ejecutar nada.
  return null;
}

if (!SpeechRecognition) {
  // Si el navegador no soporta Web Speech API, informa y deja operativos los botones manuales.
  setVoiceUI(
    "Reconocimiento de voz no compatible en este navegador. Usa los botones manuales.",
    "Voz: no compatible",
    false
  );
  $("micBtn").addEventListener("click", () => {
    notify("Tu navegador no soporta Web Speech API. Puedes usar los botones.");
  });
} else {
  // Crea la instancia del reconocedor en español de España, en modo continuo y resultados finales.
  recognition = new SpeechRecognition();
  recognition.lang = "es-ES";
  recognition.continuous = true;
  recognition.interimResults = false;

  // Se dispara cuando el micrófono empieza a escuchar.
  recognition.onstart = () => {
    setVoiceUI("Escuchando… Di un comando en español", "Voz: escuchando", true);
  };

  // Se dispara cuando el navegador devuelve una transcripción reconocida.
  recognition.onresult = (event) => {
    const lastResult = event.results[event.results.length - 1];
    if (!lastResult || !lastResult.isFinal) return;

    const transcript = lastResult[0].transcript.trim();
    $("voiceTranscript").textContent = `Entendido: "${transcript}"`;

    const action = mapVoiceCommand(transcript);
    if (action) {
      $("voiceStatus").textContent = `Comando reconocido: ${action}`;
      executeAction(action, "Voz");
    } else {
      $("voiceStatus").textContent = "Comando no reconocido";
      notify("Comando no reconocido");
    }
  };

  // Maneja errores de permisos, ausencia de habla o fallos del servicio de voz.
  recognition.onerror = (event) => {
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      setVoiceUI(
        "Permiso de micrófono denegado o bloqueado. Usa los botones manuales.",
        "Voz: permiso denegado",
        false
      );
      notify("Permiso de micrófono denegado");
    } else if (event.error === "no-speech") {
      setVoiceUI("No se detectó voz. Pulsa el micrófono para reintentar.", "Voz: en espera", false);
    } else {
      setVoiceUI(`Error de voz (${event.error}). Usa los botones manuales.`, "Voz: error", false);
    }
  };

  // Actualiza el estado cuando se detiene el reconocimiento.
  recognition.onend = () => {
    if (isListening) {
      setVoiceUI("Reconocimiento detenido", "Voz: detenido", false);
    }
  };

  // Alterna entre iniciar y detener el reconocimiento al pulsar #micBtn.
  $("micBtn").addEventListener("click", () => {
    if (!isListening) {
      try {
        recognition.start();
      } catch {
        notify("No se pudo iniciar el micrófono");
      }
    } else {
      isListening = false;
      recognition.stop();
      setVoiceUI("Reconocimiento detenido", "Voz: detenido", false);
    }
  });
}

// ============================================================================
// PARTE B y C · MEDIAPIPE HAND LANDMARKER, CÁMARA Y PRIVACIDAD
// ============================================================================

let handLandmarker = null; // Instancia cargada del modelo HandLandmarker
let mediaStream = null; // Flujo de vídeo activo de la cámara
let cameraActive = false; // Indica si la cámara y el bucle de análisis están activos
let rafId = null; // Identificador del requestAnimationFrame para poder cancelarlo
let lastVideoTime = -1; // Marca de tiempo del último fotograma procesado
let lastGestureTime = 0; // Momento (ms) en que se disparó el último gesto
const COOLDOWN_MS = 1400; // Tiempo de espera (1,4 s) para evitar ejecuciones repetidas

// Guarda posiciones X recientes de la muñeca (landmark 0) y su timestamp para detectar deslizamientos.
const wristHistory = [];
const MAX_HISTORY = 10;

// Carga de forma perezosa (solo cuando se activa la cámara) los recursos WASM y el modelo de manos.
async function ensureHandLandmarker() {
  if (handLandmarker) return handLandmarker;

  $("handStatus").textContent = "Cargando modelo MediaPipe HandLandmarker…";
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );

  handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO", // Modo optimizado para secuencias de vídeo continuas
    numHands: 2, // Permite detectar hasta dos manos (necesario para manos juntas/cruzadas)
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.6,
  });

  return handLandmarker;
}

// Determina qué dedos están extendidos comparando puntas y articulaciones en el eje Y
// (en coordenadas normalizadas de imagen, un valor menor de "y" significa posición más alta).
function getExtendedFingers(landmarks) {
  const indexExt = landmarks[8].y < landmarks[6].y; // Punta índice (8) sobre PIP (6)
  const middleExt = landmarks[12].y < landmarks[10].y; // Punta medio (12) sobre PIP (10)
  const ringExt = landmarks[16].y < landmarks[14].y; // Punta anular (16) sobre PIP (14)
  const pinkyExt = landmarks[20].y < landmarks[18].y; // Punta meñique (20) sobre PIP (18)

  // Pulgar extendido hacia arriba respecto a sus articulaciones IP (3) y MCP (2).
  const thumbUp = landmarks[4].y < landmarks[3].y && landmarks[4].y < landmarks[2].y;

  const fingersUpCount =
    (indexExt ? 1 : 0) + (middleExt ? 1 : 0) + (ringExt ? 1 : 0) + (pinkyExt ? 1 : 0);

  return {
    thumbUp,
    indexExt,
    middleExt,
    ringExt,
    pinkyExt,
    fingersUpCount,
  };
}

// Analiza el desplazamiento horizontal de la muñeca en una ventana breve (< 900 ms)
// para reconocer los gestos de deslizamiento lateral.
function detectSwipe(wristX) {
  const now = performance.now();
  wristHistory.push({ x: wristX, t: now });
  while (wristHistory.length > MAX_HISTORY) {
    wristHistory.shift();
  }
  if (wristHistory.length < 5) return null;

  const first = wristHistory[0];
  const last = wristHistory[wristHistory.length - 1];
  if (last.t - first.t > 900) return null;

  const deltaX = last.x - first.x;
  if (deltaX <= -0.16) {
    wristHistory.length = 0;
    return "Abrir puerta"; // Deslizar derecha -> izquierda
  }
  if (deltaX >= 0.16) {
    wristHistory.length = 0;
    return "Cerrar puerta"; // Deslizar izquierda -> derecha
  }
  return null;
}

// Regla geométrica para "Dos manos juntas/cruzadas en el centro":
// comprueba que ambas manos estén en la franja central y que sus muñecas o palmas estén cerca.
function areHandsCloseOrCrossed(handA, handB) {
  const wristA = handA[0];
  const wristB = handB[0];
  const palmA = handA[9];
  const palmB = handB[9];

  const distWrists = Math.hypot(wristA.x - wristB.x, wristA.y - wristB.y);
  const distPalms = Math.hypot(palmA.x - palmB.x, palmA.y - palmB.y);

  const centerA = palmA.x > 0.22 && palmA.x < 0.78;
  const centerB = palmB.x > 0.22 && palmB.x < 0.78;

  return centerA && centerB && (distWrists < 0.22 || distPalms < 0.18);
}

// Evalúa los landmarks detectados y devuelve el nombre del gesto y la acción asociada.
function classifyGesture(multiHandLandmarks) {
  if (!multiHandLandmarks || multiHandLandmarks.length === 0) {
    return { gestureName: null, action: null };
  }

  // 1. Dos manos juntas/cruzadas en el centro -> Detener equipos
  if (multiHandLandmarks.length >= 2) {
    if (areHandsCloseOrCrossed(multiHandLandmarks[0], multiHandLandmarks[1])) {
      return { gestureName: "Manos juntas / cruzadas", action: "Detener equipos" };
    }
  }

  const lm = multiHandLandmarks[0];
  const f = getExtendedFingers(lm);

  // 2. Pulgar arriba (pulgar extendido hacia arriba y otros dedos doblados) -> Confirmar tarea
  if (f.thumbUp && f.fingersUpCount === 0) {
    return { gestureName: "Pulgar arriba", action: "Confirmar tarea" };
  }

  // 3. Mano abierta (mayoría de los dedos extendidos) -> Iniciar carga
  if (f.fingersUpCount >= 3) {
    return { gestureName: "Mano abierta", action: "Iniciar carga" };
  }

  // 4. Puño cerrado (ningún dedo extendido y pulgar no hacia arriba) -> Pausar operación
  if (!f.thumbUp && f.fingersUpCount === 0) {
    return { gestureName: "Puño cerrado", action: "Pausar operación" };
  }

  // 5 y 6. Deslizamientos horizontales de la muñeca -> Abrir / Cerrar puerta
  const swipeAction = detectSwipe(lm[0].x);
  if (swipeAction === "Abrir puerta") {
    return { gestureName: "Deslizar derecha → izquierda", action: "Abrir puerta" };
  }
  if (swipeAction === "Cerrar puerta") {
    return { gestureName: "Deslizar izquierda → derecha", action: "Cerrar puerta" };
  }

  return { gestureName: "Mano detectada (sin gesto activo)", action: null };
}

// Dibuja los puntos de referencia (landmarks) sobre #handCanvas como feedback visual.
function drawLandmarks(canvas, multiHandLandmarks) {
  const ctx = canvas.getContext("2d");
  canvas.width = canvas.clientWidth || 640;
  canvas.height = canvas.clientHeight || 330;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!multiHandLandmarks || !multiHandLandmarks.length) return;

  multiHandLandmarks.forEach((landmarks) => {
    ctx.fillStyle = "#f2b51d";
    landmarks.forEach((pt, idx) => {
      const x = pt.x * canvas.width;
      const y = pt.y * canvas.height;
      // Destaca la muñeca (0) y las puntas de los dedos (4, 8, 12, 16, 20).
      const radius = idx === 0 || [4, 8, 12, 16, 20].includes(idx) ? 5 : 3;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
  });
}

// Bucle de análisis sincronizado con requestAnimationFrame: solo procesa si hay fotograma nuevo.
function processVideoFrame() {
  if (!cameraActive || !handLandmarker) return;

  const video = $("cameraVideo");
  const canvas = $("handCanvas");

  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    const results = handLandmarker.detectForVideo(video, now);
    const hands = results.landmarks || [];

    drawLandmarks(canvas, hands);

    if (!hands.length) {
      $("handStatus").textContent = "Cámara activa · No se detecta ninguna mano";
    } else {
      const { gestureName, action } = classifyGesture(hands);
      $("handStatus").textContent = `Cámara activa · ${gestureName}`;

      // Aplica el cooldown para evitar disparar varias veces la misma orden en fotogramas seguidos.
      if (action && now - lastGestureTime >= COOLDOWN_MS) {
        lastGestureTime = now;
        $("handStatus").textContent = `Gesto reconocido: ${gestureName} → ${action}`;
        executeAction(action, "Gesto");
      }
    }
  }

  rafId = requestAnimationFrame(processVideoFrame);
}

// Solicita permiso de cámara al pulsar "Activar cámara", muestra el vídeo y arranca el análisis.
async function startCamera() {
  if (cameraActive) return;

  try {
    await ensureHandLandmarker();

    // Resolución moderada (640x360) para mantener buena fluidez en equipos y móviles.
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: "user" },
      audio: false,
    });

    const video = $("cameraVideo");
    const canvas = $("handCanvas");
    const placeholder = $("cameraPlaceholder");

    video.srcObject = mediaStream;
    video.hidden = false;
    canvas.hidden = false;
    if (placeholder) placeholder.hidden = true;

    await video.play();

    cameraActive = true;
    lastVideoTime = -1;
    wristHistory.length = 0;

    $("startCamera").disabled = true;
    $("stopCamera").disabled = false;
    $("stateCamera").textContent = "Cámara: activa (procesamiento local en el navegador)";
    $("handStatus").textContent = "Cámara activa · Esperando mano frente a la cámara";

    rafId = requestAnimationFrame(processVideoFrame);
  } catch (err) {
    // Distingue denegación explícita de permisos de otros fallos de hardware/entorno.
    const denied =
      err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
    $("handStatus").textContent = denied
      ? "Permiso de cámara denegado. Puedes usar los botones manuales o el control por voz."
      : "No se pudo iniciar la cámara. Verifica permisos o disponibilidad del dispositivo.";
    $("stateCamera").textContent = denied ? "Cámara: permiso denegado" : "Cámara: no disponible";
    notify(denied ? "Permiso de cámara denegado" : "Error al activar la cámara");
  }
}

// Detiene el bucle, libera todas las pistas del MediaStream y restaura el estado inicial.
function stopCamera() {
  cameraActive = false;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }

  const video = $("cameraVideo");
  const canvas = $("handCanvas");
  const placeholder = $("cameraPlaceholder");

  if (video) {
    video.pause();
    video.srcObject = null;
    video.hidden = true;
  }

  if (canvas) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = true;
  }

  if (placeholder) placeholder.hidden = false;

  $("startCamera").disabled = false;
  $("stopCamera").disabled = true;
  $("stateCamera").textContent = "Cámara: apagada";
  $("handStatus").textContent = "Cámara apagada. Pistas de vídeo liberadas.";
}

$("startCamera").addEventListener("click", startCamera);
$("stopCamera").addEventListener("click", stopCamera);

// Renderiza el estado inicial de la lista de tareas al cargar la página.
renderTasks();
