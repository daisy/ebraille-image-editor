import { goToNavigationPage, goToNextImage, goToPreviousImage } from "./navigation.js";
import { saveSession, loadSession, getImageInfo, setImageInfo } from "./state.js";
import { getPublicationRoot } from "./publication.js";
import { closePublication, savePublication, exportPublication,
         getRecentPublications } from "./io.js";

export function createOverlay(publication) {
    getToolbar(publication);
    if (loadSession().helpShown)
        toggleHelpOverlay(true);
}

function getToolbar(publication) {
    let toolbar = document.getElementById("image-editor-toolbar");
    if (!toolbar) {
        toolbar = document.createElement("aside");
        toolbar.id = "image-editor-toolbar";
        toolbar.innerHTML = `
            <div id="image-editor-info">
               <span id="image-editor-position"></span>
               <span id="image-editor-file"></span>
               <span id="image-editor-status"></span>
            </div>
            <div id="image-editor-status-indicator"></div>
            <button id="image-editor-help-button"> ? </button>
            <button id="image-editor-minimize-button"> ▼ </button>`;
        document.body.append(toolbar);
        if (loadSession().toolbarMinimized) {
            toolbar.classList.toggle("minimized", true);
            toolbar.querySelector("#image-editor-minimize-button").textContent = "▲";
        }
        const helpButton = document.getElementById("image-editor-help-button");
        const minimizeButton = document.getElementById("image-editor-minimize-button");
        helpButton.addEventListener("click", toggleHelpOverlay);
        minimizeButton.addEventListener("click", toggleToolbarSize(toolbar));
    }
    return toolbar;
}

function toggleToolbarSize(toolbar) {
    return function() {
        const minimized = !loadSession().toolbarMinimized;
        saveSession({toolbarMinimized: minimized});
        toolbar.classList.toggle("minimized", minimized);
        toolbar.querySelector("#image-editor-minimize-button").textContent = minimized ? "▲" : "▼";
    };
}

/**
 * Focus the given image. This assumed the right page is already loaded and shown on screen.
 *
 * If the given image is null, clear the focus and toolbar.
 */
function focusImage(publication) {
    return async function(image) {
        document.querySelectorAll(".image-editor-current")
                .forEach(element => element.classList.remove("image-editor-current"));
        const toolbar = getToolbar(publication);
        const position = toolbar.querySelector("#image-editor-position");
        const file = toolbar.querySelector("#image-editor-file");
        const status = toolbar.querySelector("#image-editor-status");
        const indicator = toolbar.querySelector("#image-editor-status-indicator");
        indicator.classList.remove("needs-action");
        indicator.classList.remove("complete");
        indicator.classList.remove("non-tactile");
        if (image) {
            const element = document.querySelectorAll("img")[image.index];
            if (element) {
                element.classList.add("image-editor-current");
                element.classList.remove("needs-action");
                element.classList.remove("complete");
                element.classList.remove("non-tactile");
                const state = await getImageInfo(image);
                if (state.nonTactile)
                    element.classList.add("non-tactile");
                else if (state.tactileSource)
                    element.classList.add("complete");
                else
                    element.classList.add("needs-action");
                // scroll image into view
                element.focus({preventScroll: true});
                element.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                    inline: "nearest"
                });
                // update toolbar
                position.textContent = `Image ${image.globalIndex + 1} / ${publication.getImageCount()}`;
                file.textContent = publication.getRelativizePath(new URL(element.src));
                status.textContent = state.nonTactile
                    ? "Non-tactile"
                    : state.tactileSource
                        ? "Has tactile alternative ✓"
                        : "Needs tactile alternative ⚠";
                if (state.nonTactile)
                    indicator.classList.add("non-tactile");
                else if (state.tactileSource)
                    indicator.classList.add("complete");
                else
                    indicator.classList.add("needs-action");
            }
        } else {
            position.textContent = "";
            file.textContent = "";
            status.textContent = "";
        }
    };
}

function toggleHelpOverlay(force = null) {
    let overlay = document.getElementById("image-editor-help-overlay");
    if (!overlay) {
        if (force == false) {
            saveSession({helpShown: false});
            return;
        }
        overlay = document.createElement("div");
        overlay.id = "image-editor-help-overlay";
        overlay.classList.add("image-editor-overlay");
        overlay.hidden = true;
        overlay.innerHTML = `
            <div>
                <h2>Image editor: commands</h2>
                <table>
                    <tr>
                        <td><kbd class="letter">?</kbd><span class="key-sep"></span><kbd class="letter">h</kbd></td>
                        <td>Show/hide help</td>
                    </tr>
                    <tr>
                        <td><span class="key-opt key-opt-open">[</span><kbd>Shift</kbd> <span class="key-plus">+</span><span class="key-opt">]</span> <span class="key-group">{</span><kbd class="letter">n</kbd><span class="key-sep"></span><kbd class="letter">f</kbd><span class="key-sep"></span><kbd>&rarr;</kbd><span class="key-sep"></span><kbd>&darr;</kbd><span class="key-group">}</span></td>
                        <td>Next <span class="key-opt">[actionable]</span> image</td>
                    </tr>
                    <tr>
                        <td><span class="key-opt key-opt-open">[</span><kbd>Shift</kbd> <span class="key-plus">+</span><span class="key-opt">]</span> <span class="key-group">{</span><kbd class="letter">p</kbd><span class="key-sep"></span><kbd class="letter">b</kbd><span class="key-sep"></span><kbd>&larr;</kbd><span class="key-sep"></span><kbd>&uarr;</kbd><span class="key-group">}</span></td>
                        <td>Previous <span class="key-opt">[actionable]</span> image</td>
                    </tr>
                    <tr>
                        <td><kbd>Home</kbd></td>
                        <td>Return to navigation page</td>
                    </tr>
                    <tr>
                        <td><kbd>Enter</kbd></td>
                        <td>Choose or view tactile alternative</td>
                    </tr>
                    <tr>
                        <td><kbd class="letter">i</kbd></td>
                        <td>Mark image as non-tactile</td>
                    </tr>
                    <tr>
                        <td><span class="key-opt key-opt-open">[</span><kbd>Ctrl</kbd> <span class="key-plus">+</span><span class="key-opt">]</span> <kbd class="letter">s</kbd></td>
                        <td>Save (for continued editing)</td>
                    </tr>
                    <tr>
                        <td><kbd class="letter">e</kbd></td>
                        <td>Export (final output)</td>
                    </tr>
                    <tr>
                        <td><kbd class="letter">q</kbd></td>
                        <td>Close publication</td>
                    </tr>
                    <tr>
                        <td><kbd>Esc</kbd><span class="key-sep"></span><kbd class="letter">q</kbd></td>
                        <td>Close dialog</td>
                    </tr>
                </table>
            </div>`;
        document.body.append(overlay);
        overlay.addEventListener("click", event => {
            if (event.target === overlay)
                toggleHelpOverlay(false);
        });
    }
    if (force == false || force == true)
        overlay.hidden = !force;
    else
        overlay.hidden = !overlay.hidden;
    saveSession({helpShown: !overlay.hidden});
}

let tactileAlternativeDialogShown = false;
let previewURL = null;

function toggleTactileAlternativeDialog(publication, force = null) {
    let dialog = document.getElementById("image-editor-tactile-alternative-dialog");
    if (!dialog) {
        if (force == false)
            return;
        dialog = document.createElement("div");
        dialog.id = "image-editor-tactile-alternative-dialog";
        dialog.classList.add("image-editor-overlay");
        dialog.hidden = true;
        dialog.innerHTML = `
            <div>
                <h2>Tactile alternative</h2>
                <div>
                    <div id="image-editor-tactile-alternative-selected-file">
                        No file selected.
                    </div>
                    <button id="image-editor-tactile-alternative-choose" class="image-editor-button">
                        Choose...
                    </button>
                </div>
                <div id="image-editor-tactile-alternative-preview-container"></div>
                <div class="image-editor-dialog-buttons">
                    <button id="image-editor-tactile-alternative-remove"> Remove </button>
                    <button id="image-editor-tactile-alternative-close"> Close </button>
                </div>
            </div>`;
        document.body.append(dialog);
        dialog.querySelector("#image-editor-tactile-alternative-choose").addEventListener(
            "click",
            async () => {
                const result = await window.electronAPI.showOpenDialog({
                    properties: ["openFile"],
                    title: "Choose tactile alternative",
                    filters: [
                        { name: "Tactile graphics", extensions: ["jpg", "jpeg", "png", "svg", "pdf"] }
                    ]
                });
                if (result.canceled || !result.filePaths.length)
                    return;
                const filePath = result.filePaths[0];
                const image = loadSession().currentImage;
                await attachSelectedFile(image, filePath, publication);
            });
        dialog.querySelector("#image-editor-tactile-alternative-remove").addEventListener(
            "click",
            async () => {
                const image = loadSession().currentImage;
                await attachSelectedFile(image, null, publication);
            });
        dialog.querySelector("#image-editor-tactile-alternative-close").addEventListener(
            "click",
            () => toggleTactileAlternativeDialog(publication, false));
        dialog.addEventListener("click", event => {
            if (event.target === dialog)
                toggleTactileAlternativeDialog(publication, false);
        });
    }
    if (force == false || force == true)
        dialog.hidden = !force;
    else
        dialog.hidden = !dialog.hidden;
    if (dialog.hidden)
        previewURL = null;
    tactileAlternativeDialogShown = !dialog.hidden;
    return dialog;
}

async function attachSelectedFile(image, filePath, publication) {
    if (filePath) {
        const name = filePath.split("/").pop();
        await setImageInfo(image, {
            tactileSource: { name, filePath },
            nonTactile: false
        });
    } else {
        await setImageInfo(image, {tactileSource: null});
    }
    await focusImage(publication)(image);
    await showTactileAlternative(publication, image);
}

async function showTactileAlternative(publication, image) {
    const file = (await getImageInfo(image)).tactileSource;
    const dialog = toggleTactileAlternativeDialog(publication, true);
    const previewContainer = dialog.querySelector("#image-editor-tactile-alternative-preview-container");
    const filename = dialog.querySelector("#image-editor-tactile-alternative-selected-file");
    const removeButton = dialog.querySelector("#image-editor-tactile-alternative-remove");
    previewContainer.replaceChildren();
    if (!file) {
        filename.textContent = "(none)"; // "No file selected.";
        removeButton.disabled = true;
        const message = document.createElement("p");
        message.className = "image-editor-empty-preview";
        message.textContent = "No tactile alternative attached.";
        previewContainer.append(message);
    } else {
        filename.textContent = file.name;
        removeButton.disabled = false;
        previewURL = "file://" + file.filePath;
        const type = guessMediaType(file.name);
        let element; {
            if (type && type.startsWith("image/")) {
                element = document.createElement("img");
                element.src = previewURL;
                element.style.maxWidth = "100%";
            } else {
                // Includes PDFs and any browser-supported formats.
                element = document.createElement("iframe");
                element.src = previewURL;
                element.style.width = "100%";
                element.style.height = "500px";
            }
        }
        previewContainer.append(element);
    }
}

async function markImageAsNonTactile(image, callback) {
    await setImageInfo(image, {nonTactile: true});
    await callback(image);
}

function guessMediaType(name) {
    const ext = name.split(".").pop().toLowerCase();
    return {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        svg: "image/svg+xml",
        pdf: "application/pdf"
    }[ext];
}

async function isActionRequired(image) {
    const state = await getImageInfo(image);
    return !state.nonTactile && !state.tactileSource;
}

export async function showRecentPublications() {
    const container = document.getElementById("recent-publications");
    if (!container) return;
    const recent = getRecentPublications();
    if (recent.length === 0) return;
    const checks = await Promise.all(
        recent.map(e => window.electronAPI.pathExists(e.path)));
    const valid = recent.filter((_, i) => checks[i]);
    if (valid.length !== recent.length)
        localStorage.setItem("image-editor-recent", JSON.stringify(valid));
    if (valid.length === 0) return;
    const heading = document.createElement("h2");
    heading.textContent = "Recent";
    container.appendChild(heading);
    const list = document.createElement("ul");
    for (const entry of valid) {
        const li = document.createElement("li");
        li.addEventListener("click", async () => {
            let filePath = entry.path;
            if (entry.zip) {
                sessionStorage.setItem("image-editor-zip-source", filePath);
                filePath = await window.electronAPI.extractZip(filePath);
            }
            window.location.href = "file://" + filePath;
        });
        const title = document.createElement("div");
        title.className = "recent-title";
        title.textContent = entry.title
            || entry.path.split("/").slice(-2, -1)[0]
            || "Untitled";
        li.appendChild(title);
        const pathDiv = document.createElement("div");
        pathDiv.className = "recent-path";
        pathDiv.textContent = entry.zip
            ? entry.path
            : entry.path.replace(/\/[^/]+$/, "");
        li.appendChild(pathDiv);
        list.appendChild(li);
    }
    container.appendChild(list);
}

export function installKeyboard(publication) {
    document.addEventListener(
        "keydown",
        async event => {
            if (event.target.matches("input, textarea"))
                return;
            if (tactileAlternativeDialogShown) {
                switch (event.key) {
                case "Escape":
                case "q":
                    toggleTactileAlternativeDialog(publication, false);
                    break;
                }
            } else {
                if ((event.ctrlKey || event.metaKey) && event.key === "s") {
                    event.preventDefault();
                    await savePublication(publication);
                    return;
                }
                switch (event.key) {
                case "ArrowRight":
                case "ArrowDown":
                case "ArrowLeft":
                case "ArrowUp":
                    event.preventDefault();
                    break;
                }
                switch (event.key) {
                case "?":
                case "h":
                    toggleHelpOverlay();
                    break;
                case "n":
                case "f":
                case "ArrowRight":
                case "ArrowDown":
                    if (!event.shiftKey) {
                        if (!(await goToNextImage(publication, focusImage(publication))))
                            window.alert("No next image");
                        break;
                    }
                case "N":
                case "F":
                    if (!(await goToNextImage(publication,
                                              focusImage(publication),
                                              isActionRequired)))
                        window.alert("No next image needing action");
                    break;
                case "p":
                case "b":
                case "ArrowLeft":
                case "ArrowUp":
                    if (!event.shiftKey) {
                        if (!(await goToPreviousImage(publication, focusImage(publication))))
                            window.alert("No previous image");
                        break;
                    }
                case "P":
                case "B":
                    if (!(await goToPreviousImage(publication,
                                                  focusImage(publication),
                                                  isActionRequired)))
                        window.alert("No previous image needing action");
                    break;
                case "Enter": {
                    const image = loadSession().currentImage;
                    if (image)
                        await showTactileAlternative(publication, image);
                    else
                        window.alert("Not at an image");
                    break;
                }
                case "i":
                    const image = loadSession().currentImage;
                    if (image)
                        await markImageAsNonTactile(image, focusImage(publication));
                    else
                        window.alert("Not at an image");
                    break;
                case "s":
                    await savePublication(publication);
                    break;
                case "e":
                    await exportPublication(publication);
                    break;
                case "Home":
                    await goToNavigationPage(publication, focusImage(publication));
                    break;
                // FIXME: alternative way to close dialogs: click in area around dialog
                case "Escape":
                    toggleHelpOverlay(false);
                    break;
                case "q":
                    if (loadSession().helpShown)
                        toggleHelpOverlay(false);
                    else
                        await closePublication(publication);
                    break;
                }
            }
        }
    );
}
