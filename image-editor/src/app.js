import { discoverPublication } from "./publication.js";
import { createOverlay, installKeyboard } from "./ui.js";
import { installPageLoader } from "./page-loader.js";

let started = false;

async function initApp() {
    ensureEditorCSS();
    const publication = await discoverPublication();
    document.title = publication.title;
    createOverlay(publication);
    installKeyboard(publication);
    installPageLoader(publication);
    started = true;
}

async function startImageEditor() {
    ensureEditorCSS();
    const publication = await discoverPublication();
    createOverlay(publication);
    if (!started) {
        installKeyboard(publication);
        installPageLoader(publication);
        started = true;
    }
}

function ensureEditorCSS() {
    if (document.querySelector("link[data-image-editor]"))
        return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = window.electronAPI.editorURL + "/ui.css";
    link.dataset.imageEditor = "";
    document.head.append(link);
}

// initial startup
// (The script is injected by Electron after the DOM is ready, so
// document.readyState should never be "loading" here.)
if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", initApp);
else
    initApp();

// recreate overlay whenever a new page is loaded
window.addEventListener(
    "image-editor-page-loaded",
    () => startImageEditor());
