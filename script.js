const startBtn = document.getElementById("start-btn");
const labelContainer = document.getElementById("label-container");
const resultSection = document.getElementById("result-section");
const statusMessage = document.getElementById("status-message");
const webcam = document.getElementById("webcam");
const outputCanvas = document.getElementById("output-canvas");

const KLEUR_MODEL_URL = "./kleur_model/";
const IJS_MODEL_URL = "./ijs_model/";
const CONFIDENCE_THRESHOLD = 0.75;

const KLEUR_ADVICE = {
  plus_30_aperol: "Add 30% more Aperol",
  plus_10_aperol: "Add 10% more Aperol",
  perfect: "Color is perfect",
  plus_20_cava: "Add 20% more cava",
  plus_40_cava: "Add 40% more cava"
};

const IJS_ADVICE = {
  te_veel_ijs: "Too much ice",
  perfect: "Ice is perfect",
  te_weinig_ijs: "Add more ice"
};

let kleurModel = null;
let ijsModel = null;
let activeStream = null;

function showCameraBlocked() {
  statusMessage.textContent = "the camera is blocked";
  statusMessage.classList.remove("hidden");
  webcam.classList.add("hidden");
  startBtn.classList.add("hidden");
}

function getBestPrediction(predictions) {
  return predictions.reduce((best, current) =>
    current.probability > best.probability ? current : best
  );
}

async function initModels() {
  const kleurPromise = tmImage.load(
    KLEUR_MODEL_URL + "model.json",
    KLEUR_MODEL_URL + "metadata.json"
  );
  const ijsPromise = tmImage.load(
    IJS_MODEL_URL + "model.json",
    IJS_MODEL_URL + "metadata.json"
  );
  [kleurModel, ijsModel] = await Promise.all([kleurPromise, ijsPromise]);
}

async function initCamera() {
  try {
    activeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    webcam.srcObject = activeStream;
    await webcam.play();
  } catch (error) {
    showCameraBlocked();
  }
}

async function setTorch(track, enabled) {
  if (!track || typeof track.getCapabilities !== "function") return;
  const capabilities = track.getCapabilities();
  if (capabilities && capabilities.torch) {
    try {
      await track.applyConstraints({ advanced: [{ torch: enabled }] });
    } catch (error) {
      // Torch is not supported or allowed on this device/browser
    }
  }
}

async function captureAndAnalyze() {
  if (!activeStream) {
    await initCamera();
    if (!activeStream) return;
  }

  startBtn.disabled = true;
  startBtn.classList.add("taking-photo");

  try {
    if (!kleurModel || !ijsModel) {
      await initModels();
    }

    const track = activeStream.getVideoTracks()[0];
    await setTorch(track, true);
    // Give the flash and camera exposure a moment to settle
    await new Promise(resolve => setTimeout(resolve, 600));

    outputCanvas.width = webcam.videoWidth;
    outputCanvas.height = webcam.videoHeight;
    const ctx = outputCanvas.getContext("2d");
    ctx.drawImage(webcam, 0, 0, outputCanvas.width, outputCanvas.height);

    await setTorch(track, false);

    startBtn.classList.add("hidden");

    const [kleurPreds, ijsPreds] = await Promise.all([
      kleurModel.predict(outputCanvas),
      ijsModel.predict(outputCanvas)
    ]);

    const bestKleur = getBestPrediction(kleurPreds);
    const bestIjs = getBestPrediction(ijsPreds);

    if (
      bestKleur.probability >= CONFIDENCE_THRESHOLD &&
      bestIjs.probability >= CONFIDENCE_THRESHOLD
    ) {
      const kleurText = KLEUR_ADVICE[bestKleur.className] || bestKleur.className;
      const ijsText = IJS_ADVICE[bestIjs.className] || bestIjs.className;

      if (bestKleur.className === "perfect" && bestIjs.className === "perfect") {
        labelContainer.innerHTML = `<p>Your Aperol Spritz is perfect!</p>`;
      } else {
        labelContainer.innerHTML = `<p>${kleurText}</p><p>${ijsText}</p>`;
      }
      resultSection.classList.remove("hidden");
    }
  } catch (error) {
    startBtn.classList.add("hidden");
  }
}

window.addEventListener("DOMContentLoaded", () => {
  initCamera();
  initModels().catch(() => {});
});

startBtn.addEventListener("click", () => {
  captureAndAnalyze();
});
