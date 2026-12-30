const startBtn = document.getElementById("start-btn");
const restartBtn = document.getElementById("restart-btn");
const labelContainer = document.getElementById("label-container");
const resultSection = document.getElementById("result-section");
const statusMessage = document.getElementById("status-message");
const webcam = document.getElementById("webcam");
const outputCanvas = document.getElementById("output-canvas");

const MODEL_URL = "./model/";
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
let modelsReady = false;

function showCameraBlocked() {
  statusMessage.textContent = "the camera is blocked";
  statusMessage.classList.remove("hidden");
  webcam.classList.add("hidden");
  outputCanvas.classList.add("hidden");
  startBtn.classList.add("hidden");
  restartBtn.classList.add("hidden");
}

function showResultText(lines) {
  labelContainer.innerHTML = lines.map(line => `<p>${line}</p>`).join("");
  resultSection.classList.remove("hidden");
}

function getBestPrediction(predictions) {
  return predictions.reduce((best, current) =>
    current.probability > best.probability ? current : best
  );
}

async function initModels() {
  const kleurModel = await tmImage.load(
    MODEL_URL + "modelkleur.json",
    MODEL_URL + "metadatakleur.json"
  );
  const ijsModel = await tmImage.load(
    MODEL_URL + "modelijs.json",
    MODEL_URL + "metadataijs.json"
  );
  return [kleurModel, ijsModel];
}

async function initCamera() {
  try {
    activeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    webcam.srcObject = activeStream;
    webcam.classList.remove("hidden");
    await webcam.play();
  } catch (error) {
    showCameraBlocked();
  }
}

async function setTorch(track, enabled) {
  if (!track || typeof track.getCapabilities !== "function") return;
  try {
    const capabilities = track.getCapabilities();
    if (capabilities && capabilities.torch) {
      await track.applyConstraints({ advanced: [{ torch: enabled }] });
    }
  } catch (error) {
    // Torch niet ondersteund of geweigerd
  }
}

async function waitForVideoFrame() {
  if (webcam.readyState >= 2 && webcam.videoWidth > 0 && webcam.videoHeight > 0) {
    return;
  }
  await new Promise(resolve => {
    const onLoaded = () => {
      webcam.removeEventListener("loadeddata", onLoaded);
      resolve();
    };
    webcam.addEventListener("loadeddata", onLoaded);
    setTimeout(resolve, 1200);
  });
}

function freezeCameraPreview() {
  if (activeStream) {
    activeStream.getTracks().forEach(track => track.stop());
    activeStream = null;
  }
  webcam.pause();
  webcam.srcObject = null;
  webcam.classList.add("hidden");
  outputCanvas.classList.remove("hidden");
}

async function resetApp() {
  resultSection.classList.add("hidden");
  labelContainer.innerHTML = "";
  statusMessage.classList.add("hidden");
  outputCanvas.classList.add("hidden");
  restartBtn.classList.add("hidden");

  startBtn.disabled = false;
  startBtn.classList.remove("taking-photo", "hidden");

  await initCamera();
}

async function captureAndAnalyze() {
  if (!activeStream) {
    await initCamera();
    if (!activeStream) return;
  }

  startBtn.disabled = true;
  startBtn.classList.add("taking-photo");

  try {
    await waitForVideoFrame();

    const track = activeStream.getVideoTracks()[0];
    await setTorch(track, true);
    await new Promise(resolve => setTimeout(resolve, 600));

    const width = webcam.videoWidth || 640;
    const height = webcam.videoHeight || 480;
    outputCanvas.width = width;
    outputCanvas.height = height;
    const ctx = outputCanvas.getContext("2d");
    ctx.drawImage(webcam, 0, 0, width, height);

    await setTorch(track, false);
    freezeCameraPreview();
    startBtn.classList.add("hidden");

    if (!modelsReady || !kleurModel || !ijsModel) {
      [kleurModel, ijsModel] = await initModels();
      modelsReady = true;
    }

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
        showResultText(["Your Aperol Spritz is perfect!"]);
      } else {
        showResultText([kleurText, ijsText]);
      }
    }
  } catch (error) {
    freezeCameraPreview();
    startBtn.classList.add("hidden");
    showResultText(["Try again"]);
  } finally {
    restartBtn.classList.remove("hidden");
  }
}

window.addEventListener("DOMContentLoaded", () => {
  initCamera();
  initModels()
    .then(([k, i]) => {
      kleurModel = k;
      ijsModel = i;
      modelsReady = true;
    })
    .catch(() => {
      modelsReady = false;
    });
});

startBtn.addEventListener("click", () => {
  captureAndAnalyze();
});

restartBtn.addEventListener("click", () => {
  resetApp();
});
