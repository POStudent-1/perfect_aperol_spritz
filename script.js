const startBtn = document.getElementById("start-btn");
const restartBtn = document.getElementById("restart-btn");
const labelContainer = document.getElementById("label-container");
const resultSection = document.getElementById("result-section");
const statusMessage = document.getElementById("status-message");
const webcam = document.getElementById("webcam");
const outputCanvas = document.getElementById("output-canvas");
const flashOverlay = document.getElementById("flash-overlay");
const previewFrame = document.querySelector(".preview-frame");

const MODEL_URL = "./model/";
const CONFIDENCE_THRESHOLD = 0.75;

const KLEUR_ADVICE = {
  plus_30_aperol: { icon: "+", text: "Add 30% more Aperol" },
  plus_10_aperol: { icon: "+", text: "Add 10% more Aperol" },
  perfect: { icon: "✓", text: "Color is perfect" },
  plus_20_cava: { icon: "+", text: "Add 20% more cava" },
  plus_40_cava: { icon: "+", text: "Add 40% more cava" }
};

const IJS_ADVICE = {
  te_veel_ijs: { icon: "−", text: "Too much ice" },
  perfect: { icon: "✓", text: "Ice is perfect" },
  te_weinig_ijs: { icon: "+", text: "Add more ice" }
};

let kleurModel = null;
let ijsModel = null;
let activeStream = null;
let modelsReady = false;

function triggerScreenFlash() {
  flashOverlay.classList.remove("flash-active");
  // Force reflow so the animation replays cleanly on restart
  void flashOverlay.offsetWidth;
  flashOverlay.classList.add("flash-active");
}

function showCameraBlocked() {
  statusMessage.textContent = "the camera is blocked";
  statusMessage.classList.remove("hidden");
  previewFrame.classList.add("hidden");
  startBtn.classList.add("hidden");
  restartBtn.classList.add("hidden");
}

function showResultItems(items, useStamp = true) {
  labelContainer.innerHTML = items
    .map(item =>
      item.icon
        ? `<p class="result-line"><span class="cue-badge" aria-hidden="true">${item.icon}</span><span>${item.text}</span></p>`
        : `<p class="result-line"><span>${item.text}</span></p>`
    )
    .join("");

  resultSection.classList.remove("hidden", "stamp-reveal");
  if (useStamp) {
    void resultSection.offsetWidth;
    resultSection.classList.add("stamp-reveal");
  }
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
    previewFrame.classList.remove("hidden");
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
    // Torch not supported or blocked on this device/browser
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
  resultSection.classList.add("hidden", "stamp-reveal");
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

    triggerScreenFlash();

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
      if (bestKleur.className === "perfect" && bestIjs.className === "perfect") {
        showResultItems([{ icon: "✓", text: "Your Aperol Spritz is perfect!" }], true);
      } else {
        const kleurItem = KLEUR_ADVICE[bestKleur.className] || { icon: "•", text: bestKleur.className };
        const ijsItem = IJS_ADVICE[bestIjs.className] || { icon: "•", text: bestIjs.className };
        showResultItems([kleurItem, ijsItem], true);
      }
    } else {
      showResultItems([{ icon: "", text: "Hold steady & try again" }], false);
    }
  } catch (error) {
    freezeCameraPreview();
    startBtn.classList.add("hidden");
    showResultItems([{ icon: "", text: "Try again" }], false);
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
