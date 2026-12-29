import { goToNavigationPage, goToNextImage, goToPreviousImage } from "./navigation.js";
import { saveSession, loadSession, getImageInfo, setImageInfo } from "./state.js";
import { getPublicationRoot, incompleteImages } from "./publication.js";
import { closePublication, savePublication, exportPublication,
         openPublication, getRecentPublications } from "./io.js";

async function confirmExport(publication) {
    const { noAction, noTactile } = await incompleteImages(publication);
    if (noAction.length > 0) {
        const n = noAction.length;
        const result = await window.electronAPI.showMessageBox({
            type: "warning",
            message: n === 1
                ? "1 image has no tactile alternative, alt text,"
                    + " or non-tactile marking."
                : n + " images have no tactile alternative, alt text,"
                    + " or non-tactile marking.",
            buttons: ["Export Anyway", "Cancel"],
            defaultId: 1,
            cancelId: 1
        });
        if (result.response === 1) return;
    } else if (noTactile.length > 0) {
        const n = noTactile.length;
        const result = await window.electronAPI.showMessageBox({
            type: "warning",
            message: n === 1
                ? "1 image has alt text but no tactile alternative."
                : n + " images have alt text but no tactile alternative.",
            buttons: ["Export Anyway", "Cancel"],
            defaultId: 1,
            cancelId: 1
        });
        if (result.response === 1) return;
    }
    await exportPublication(publication);
}

export function createOverlay(publication) {
    getToolbar(publication);
    installImageHandlers(publication);
    if (loadSession().helpShown)
        toggleHelpOverlay(true);
}

const K = (text, letter) => `<kbd${letter ? ' class="letter"' : ''}>${text}</kbd>`;
const SEP = '<span class="key-sep"></span>';
const PLUS = '<span class="key-plus">+</span>';
const OPT_OPEN = '<span class="key-opt key-opt-open">[</span>';
const OPT_CLOSE = '<span class="key-opt">]</span>';
const GRP_OPEN = '<span class="key-group">{</span>';
const GRP_CLOSE = '<span class="key-group">}</span>';

const ACTIONS = {
    help:       { label: "Help",  shortcut: "?",
                  helpLabel: "Show/hide help",
                  helpKeys: K("?", true) + SEP + K("h", true) },
    next:       { label: "Next image",  shortcut: "\u2193",
                  helpLabel: 'Next <span class="key-opt">[actionable]</span> image',
                  helpKeys: OPT_OPEN + K("Shift") + " " + PLUS + OPT_CLOSE + " "
                            + GRP_OPEN + K("\u2193") + SEP + K("\u2192") + SEP
                            + K("n", true) + SEP + K("f", true) + GRP_CLOSE },
    nextAct:    { label: "Next actionable image",  shortcut: "Shift+\u2193" },
    prev:       { label: "Previous image",  shortcut: "\u2191",
                  helpLabel: 'Previous <span class="key-opt">[actionable]</span> image',
                  helpKeys: OPT_OPEN + K("Shift") + " " + PLUS + OPT_CLOSE + " "
                            + GRP_OPEN + K("\u2191") + SEP + K("\u2190") + SEP
                            + K("p", true) + SEP + K("b", true) + GRP_CLOSE },
    prevAct:    { label: "Previous actionable image",  shortcut: "Shift+\u2191" },
    home:       { label: "Navigation page",  shortcut: "Home",
                  helpLabel: "Return to navigation page",
                  helpKeys: K("Home") },
    tactile:    { label: "Tactile alternative...",  shortcut: "Enter",
                  helpLabel: "Choose or view tactile alternative",
                  helpKeys: K("Enter") },
    nontactile: { label: "Toggle non-tactile",  shortcut: "i",
                  labelOn: "Mark as non-tactile",
                  labelOff: "Unmark non-tactile",
                  helpLabel: "Toggle non-tactile",
                  helpKeys: K("i", true) },
    save:       { label: "Save...",  shortcut: "s",
                  helpLabel: "Save (for continued editing)",
                  helpKeys: OPT_OPEN + K("Ctrl") + " " + PLUS + OPT_CLOSE + " " + K("s", true) },
    export:     { label: "Export...",  shortcut: "e",
                  helpLabel: "Export (final output)",
                  helpKeys: K("e", true) },
    open:       { label: "Open..." },
    close:      { label: "Close publication",  shortcut: "q",
                  helpKeys: K("q", true) },
    closeDlg:   { helpLabel: "Close dialog",
                  helpKeys: K("Esc") + SEP + K("q", true) },
};

const HELP_ORDER = [
    "help", "next", "prev", "home", "tactile", "nontactile",
    "save", "export", "close", "closeDlg"
];

function actionTitle(key, hint) {
    const a = ACTIONS[key];
    const label = a.label.replace(/\.\.\.$/,"");
    let title = a.shortcut ? `${label} (${a.shortcut})` : label;
    if (hint) title += "\n" + hint;
    return title;
}

function menuItem(key) {
    const a = ACTIONS[key];
    const sc = a.shortcut
        ? `<span class="menu-shortcut">${a.shortcut}</span>` : "";
    return `<button data-action="${key}"><span>${a.label}</span>${sc}</button>`;
}

function helpRows() {
    return HELP_ORDER.map(key => {
        const a = ACTIONS[key];
        const label = a.helpLabel || a.label;
        return `<tr><td>${a.helpKeys}</td><td>${label}</td></tr>`;
    }).join("\n                    ");
}

function getToolbar(publication) {
    let toolbar = document.getElementById("image-editor-toolbar");
    if (!toolbar) {
        toolbar = document.createElement("aside");
        toolbar.id = "image-editor-toolbar";
        toolbar.innerHTML = `
            <div class="toolbar-group toolbar-nav">
                <button id="image-editor-prev" class="toolbar-icon" title="${actionTitle("prev", "Hold Shift: actionable only")}" disabled>
                    <svg width="16" height="16" viewBox="0 0 16 16"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </button>
                <button id="image-editor-next" class="toolbar-icon" title="${actionTitle("next", "Hold Shift: actionable only")}" disabled>
                    <svg width="16" height="16" viewBox="0 0 16 16"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </button>
            </div>
            <div id="image-editor-info">
                <span id="image-editor-status-indicator"></span>
                <span id="image-editor-position"></span>
                <span id="image-editor-file"></span>
            </div>
            <div class="toolbar-group toolbar-actions">
                <button id="image-editor-tactile" class="toolbar-icon" title="${actionTitle("tactile")}" disabled>
                    <svg width="16" height="16" viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="5" cy="6" r="1.3" fill="currentColor"/><path d="M2 12l3-4 2 2 3-3.5 4 5.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/></svg>
                </button>
                <button id="image-editor-nontactile" class="toolbar-icon" title="${actionTitle("nontactile")}" disabled>
                    <svg width="16" height="16" viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><line x1="3" y1="13" x2="13" y2="3" stroke="currentColor" stroke-width="1.2"/></svg>
                </button>
            </div>
            <div class="toolbar-sep"></div>
            <div class="toolbar-group">
                <button id="image-editor-menu-button" class="toolbar-icon" title="Menu">
                    <svg width="16" height="16" viewBox="0 0 16 16"><line x1="2" y1="4" x2="14" y2="4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="2" y1="12" x2="14" y2="12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                </button>
                <button id="image-editor-minimize-button" class="toolbar-icon" title="Minimize toolbar">
                    <svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </button>
            </div>
            <div id="image-editor-menu" hidden>
                ${menuItem("next")}
                ${menuItem("nextAct")}
                ${menuItem("prev")}
                ${menuItem("prevAct")}
                ${menuItem("home")}
                <div class="menu-sep"></div>
                ${menuItem("tactile")}
                ${menuItem("nontactile")}
                <div class="menu-sep"></div>
                ${menuItem("save")}
                ${menuItem("export")}
                ${menuItem("open")}
                <div class="menu-sep"></div>
                ${menuItem("close")}
                ${menuItem("help")}
            </div>`;
        document.body.append(toolbar);
        if (publication.getImageCount() > 0) {
            toolbar.querySelector("#image-editor-prev").disabled = false;
            toolbar.querySelector("#image-editor-next").disabled = false;
        }
        if (loadSession().toolbarMinimized) {
            toolbar.classList.toggle("minimized", true);
            const minBtn = toolbar.querySelector("#image-editor-minimize-button svg path");
            minBtn.setAttribute("d", "M4 10l4-4 4 4");
        }
        toolbar.querySelector("#image-editor-prev").addEventListener("click", async (e) => {
            const filter = e.shiftKey ? isActionRequired : undefined;
            if (!(await goToPreviousImage(publication, focusImage(publication), filter)))
                window.alert(filter ? "No previous image needing action" : "No previous image");
        });
        toolbar.querySelector("#image-editor-next").addEventListener("click", async (e) => {
            const filter = e.shiftKey ? isActionRequired : undefined;
            if (!(await goToNextImage(publication, focusImage(publication), filter)))
                window.alert(filter ? "No next image needing action" : "No next image");
        });
        toolbar.querySelector("#image-editor-tactile").addEventListener("click", async () => {
            const image = loadSession().currentImage;
            if (image) await showTactileAlternative(publication, image);
        });
        toolbar.querySelector("#image-editor-nontactile").addEventListener("click", async () => {
            const image = loadSession().currentImage;
            if (image) {
                await toggleNonTactile(image, focusImage(publication));
            }
        });
        const prevBtn = toolbar.querySelector("#image-editor-prev");
        const nextBtn = toolbar.querySelector("#image-editor-next");
        const PREV_PATH = "M10 3L5 8l5 5";
        const NEXT_PATH = "M6 3l5 5-5 5";
        const PREV_ACT_PATH = "M12 3L7 8l5 5M7 3L2 8l5 5";
        const NEXT_ACT_PATH = "M4 3l5 5-5 5M9 3l5 5-5 5";
        const SHIFT_HINT = "Hold Shift: actionable only";
        function updateNavShift(shift) {
            const hint = shift ? null : SHIFT_HINT;
            const suffix = shift ? "Act" : "";
            prevBtn.title = actionTitle("prev" + suffix, hint);
            nextBtn.title = actionTitle("next" + suffix, hint);
            prevBtn.querySelector("path").setAttribute("d", shift ? PREV_ACT_PATH : PREV_PATH);
            nextBtn.querySelector("path").setAttribute("d", shift ? NEXT_ACT_PATH : NEXT_PATH);
        }
        document.addEventListener("keydown", e => { if (e.key === "Shift") updateNavShift(true); });
        document.addEventListener("keyup", e => { if (e.key === "Shift") updateNavShift(false); });
        window.addEventListener("blur", () => updateNavShift(false));
        toolbar.querySelector("#image-editor-minimize-button")
            .addEventListener("click", toggleToolbarSize(toolbar));
        const menu = toolbar.querySelector("#image-editor-menu");
        toolbar.querySelector("#image-editor-menu-button").addEventListener("click", async (e) => {
            e.stopPropagation();
            if (menu.hidden) {
                const hasImages = publication.getImageCount() > 0;
                const hasImage = !!loadSession().currentImage;
                menu.querySelector("[data-action=next]").disabled = !hasImages;
                menu.querySelector("[data-action=nextAct]").disabled = !hasImages;
                menu.querySelector("[data-action=prev]").disabled = !hasImages;
                menu.querySelector("[data-action=prevAct]").disabled = !hasImages;
                menu.querySelector("[data-action=home]").disabled = !hasImages;
                menu.querySelector("[data-action=tactile]").disabled = !hasImage;
                const ntMenu = menu.querySelector("[data-action=nontactile]");
                ntMenu.disabled = !hasImage;
                if (hasImage) {
                    const info = await getImageInfo(loadSession().currentImage);
                    const nt = ACTIONS.nontactile;
                    ntMenu.querySelector("span").textContent = info.nonTactile ? nt.labelOff : nt.labelOn;
                } else {
                    ntMenu.querySelector("span").textContent = ACTIONS.nontactile.label;
                }
            }
            menu.hidden = !menu.hidden;
        });
        document.addEventListener("click", () => { menu.hidden = true; });
        menu.addEventListener("click", async (e) => {
            const btn = e.target.closest("[data-action]");
            if (!btn) return;
            menu.hidden = true;
            switch (btn.dataset.action) {
            case "next":
                if (!(await goToNextImage(publication, focusImage(publication))))
                    window.alert("No next image");
                break;
            case "nextAct":
                if (!(await goToNextImage(publication, focusImage(publication), isActionRequired)))
                    window.alert("No next image needing action");
                break;
            case "prev":
                if (!(await goToPreviousImage(publication, focusImage(publication))))
                    window.alert("No previous image");
                break;
            case "prevAct":
                if (!(await goToPreviousImage(publication, focusImage(publication), isActionRequired)))
                    window.alert("No previous image needing action");
                break;
            case "home":
                await goToNavigationPage(publication, focusImage(publication));
                break;
            case "tactile": {
                const img = loadSession().currentImage;
                if (img) await showTactileAlternative(publication, img);
                else window.alert("Not at an image");
                break;
            }
            case "nontactile": {
                const img = loadSession().currentImage;
                if (img) await toggleNonTactile(img, focusImage(publication));
                else window.alert("Not at an image");
                break;
            }
            case "help": toggleHelpOverlay(); break;
            case "open": await openPublication(); break;
            case "save": await savePublication(publication); break;
            case "export": await confirmExport(publication); break;
            case "close": await closePublication(publication); break;
            }
        });
    }
    return toolbar;
}

function toggleToolbarSize(toolbar) {
    return function() {
        const minimized = !loadSession().toolbarMinimized;
        saveSession({toolbarMinimized: minimized});
        toolbar.classList.toggle("minimized", minimized);
        toolbar.querySelector("#image-editor-minimize-button svg path")
            .setAttribute("d", minimized ? "M4 10l4-4 4 4" : "M4 6l4 4 4-4");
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
        const indicator = toolbar.querySelector("#image-editor-status-indicator");
        indicator.classList.remove("needs-action", "complete", "non-tactile");
        const hasImages = publication.getImageCount() > 0;
        toolbar.querySelector("#image-editor-prev").disabled = !hasImages;
        toolbar.querySelector("#image-editor-next").disabled = !hasImages;
        const tacBtn = toolbar.querySelector("#image-editor-tactile");
        tacBtn.disabled = !image;
        const ntBtn = toolbar.querySelector("#image-editor-nontactile");
        ntBtn.disabled = !image;
        if (image) {
            const element = document.querySelectorAll("img")[image.index];
            if (element) {
                element.classList.add("image-editor-current");
                element.classList.remove("needs-action");
                element.classList.remove("complete");
                element.classList.remove("non-tactile");
                const state = await getImageInfo(image);
                const nt = ACTIONS.nontactile;
                const isNT = state.nonTactile;
                const hasTac = !!state.tactileSource && !isNT;
                ntBtn.title = actionTitle("nontactile").replace(nt.label, isNT ? nt.labelOff : nt.labelOn);
                ntBtn.classList.toggle("toggled", isNT);
                tacBtn.classList.toggle("toggled", hasTac);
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
            tacBtn.classList.remove("toggled");
            ntBtn.classList.remove("toggled");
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
                    ${helpRows()}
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
                <div id="image-editor-nontactile-section">
                    <label id="image-editor-tactile-alternative-nontactile">
                        <input type="checkbox" id="image-editor-nontactile-checkbox">
                        This image does not need a tactile alternative (e.g. decorative)
                    </label>
                </div>
                <div>
                    <div id="image-editor-tactile-alternative-selected-file">
                        No file selected.
                    </div>
                    <button id="image-editor-tactile-alternative-choose" class="image-editor-button">
                        Choose...
                    </button>
                    <button id="image-editor-tactile-alternative-remove" class="image-editor-button"> Remove </button>
                </div>
                <div id="image-editor-tactile-alternative-preview-container"></div>
                <div id="image-editor-alt-text-section">
                    <label for="image-editor-alt-text">Alt text</label>
                    <textarea id="image-editor-alt-text" rows="2"
                              placeholder="Describe this image"></textarea>
                </div>
                <div class="image-editor-dialog-buttons">
                    <span style="flex:1"></span>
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
        dialog.querySelector("#image-editor-alt-text").addEventListener(
            "input",
            async (e) => {
                const image = loadSession().currentImage;
                if (image)
                    await setImageInfo(image, {altText: e.target.value});
            });
        dialog.querySelector("#image-editor-nontactile-checkbox").addEventListener(
            "change",
            async (e) => {
                const image = loadSession().currentImage;
                if (image) {
                    await setImageInfo(image, {nonTactile: e.target.checked});
                    await focusImage(publication)(image);
                    await showTactileAlternative(publication, image);
                }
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
    const info = await getImageInfo(image);
    const file = info.tactileSource;
    const isNT = info.nonTactile;
    const dialog = toggleTactileAlternativeDialog(publication, true);
    const previewContainer = dialog.querySelector("#image-editor-tactile-alternative-preview-container");
    const filename = dialog.querySelector("#image-editor-tactile-alternative-selected-file");
    const removeButton = dialog.querySelector("#image-editor-tactile-alternative-remove");
    const chooseButton = dialog.querySelector("#image-editor-tactile-alternative-choose");
    const ntCheckbox = dialog.querySelector("#image-editor-nontactile-checkbox");
    ntCheckbox.checked = isNT;
    chooseButton.disabled = isNT;
    previewContainer.classList.toggle("disabled", isNT);
    const altTextArea = dialog.querySelector("#image-editor-alt-text");
    altTextArea.value = info.altText || "";
    previewContainer.replaceChildren();
    if (!file) {
        filename.textContent = "(none)";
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

async function toggleNonTactile(image, callback) {
    const state = await getImageInfo(image);
    await setImageInfo(image, {nonTactile: !state.nonTactile});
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

function findPublicationImage(publication, imgIndex) {
    let currentDoc = loadSession().currentDocument;
    if (!currentDoc) {
        const base = document.querySelector("base");
        if (base) currentDoc = base.href.split("#")[0];
    }
    if (!currentDoc) return null;
    return publication.images.find(
        img => img.document === currentDoc && img.index === imgIndex);
}

let hoverTooltip = null;

function installImageHandlers(publication) {
    const imgs = document.querySelectorAll("img");
    imgs.forEach((el, domIndex) => {
        el.style.cursor = "pointer";
        el.addEventListener("click", async (e) => {
            if (e.target.closest("#image-editor-toolbar")) return;
            const image = findPublicationImage(publication, domIndex);
            if (!image) return;
            saveSession({currentImage: image});
            await focusImage(publication)(image);
            await showTactileAlternative(publication, image);
        });
        el.addEventListener("mouseenter", async () => {
            const image = findPublicationImage(publication, domIndex);
            if (!image) return;
            const info = await getImageInfo(image);
            if (!info.tactileSource || info.nonTactile) return;
            const src = "file://" + info.tactileSource.filePath;
            const type = guessMediaType(info.tactileSource.name);
            hoverTooltip = document.createElement("div");
            hoverTooltip.className = "image-editor-hover-thumbnail";
            let thumb;
            if (type && type.startsWith("image/")) {
                thumb = document.createElement("img");
                thumb.src = src;
            } else {
                thumb = document.createElement("div");
                thumb.className = "image-editor-hover-pdf";
                const frame = document.createElement("iframe");
                frame.src = src + "#toolbar=0&navpanes=0";
                frame.scrolling = "no";
                thumb.append(frame);
            }
            hoverTooltip.append(thumb);
            document.body.append(hoverTooltip);
            const rect = el.getBoundingClientRect();
            hoverTooltip.style.left = rect.right + 8 + "px";
            hoverTooltip.style.top = rect.top + "px";
            const tipRect = hoverTooltip.getBoundingClientRect();
            if (tipRect.right > window.innerWidth - 8)
                hoverTooltip.style.left = (rect.left - tipRect.width - 8) + "px";
            if (tipRect.bottom > window.innerHeight - 52)
                hoverTooltip.style.top = (window.innerHeight - 52 - tipRect.height) + "px";
        });
        el.addEventListener("mouseleave", () => {
            if (hoverTooltip) {
                hoverTooltip.remove();
                hoverTooltip = null;
            }
        });
    });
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
                        await toggleNonTactile(image, focusImage(publication));
                    else
                        window.alert("Not at an image");
                    break;
                case "s":
                    await savePublication(publication);
                    break;
                case "e":
                    await confirmExport(publication);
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
