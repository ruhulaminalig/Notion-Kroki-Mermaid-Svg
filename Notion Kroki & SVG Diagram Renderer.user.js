// ==UserScript==
// @name         Notion Kroki & SVG Renderer (Auto-Detect)
// @namespace    https://kroki.io/
// @version      2.0.0
// @description  Auto-detects Mermaid, Graphviz, D2, PlantUML, and SVG blocks in Notion and renders via Kroki POST
// @match        https://www.notion.so/*
// @match        https://notion.so/*
// @grant        GM_xmlhttpRequest
// @connect      kroki.io
// ==/UserScript==

(function () {
    'use strict';

    const KNOWN_LANGS = ['mermaid', 'graphviz', 'dot', 'plantuml', 'd2', 'pikchr', 'svgbob'];

    const detectDiagram = (block) => {
        // Grab code text regardless of whether Notion uses <code> or contenteditable
        const codeNode =
            block.querySelector('code') ||
            block.querySelector('[data-content-editable-leaf="true"]') ||
            block.querySelector('.notranslate');

        if (!codeNode) return null;
        const code = (codeNode.innerText || codeNode.textContent || '').trim();
        if (!code) return null;

        // 1. Auto-detect raw SVG by content
        if (/^<svg[\s>]/i.test(code) && /<\/svg>\s*$/i.test(code)) {
            return { kind: 'svg', code };
        }

        // 2. Auto-detect Mermaid by first line
        if (/^(graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|mindmap)\b/m.test(code)) {
            return { kind: 'mermaid', code };
        }

        // 3. Auto-detect PlantUML
        if (/^@startuml\b/m.test(code)) {
            return { kind: 'plantuml', code };
        }

        // 4. Fallback: scan all buttons/labels inside the block for a Kroki language
        const labels = Array.from(block.querySelectorAll('[role="button"], button, span'))
            .map((el) => (el.innerText || '').trim().toLowerCase());

        for (const lang of KNOWN_LANGS) {
            if (labels.includes(lang)) {
                return { kind: lang === 'dot' ? 'graphviz' : lang, code };
            }
        }

        return null;
    };

    const hashStr = (s) => {
        let h = 0;
        for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
        return String(h);
    };

    const fetchKroki = (kind, source) =>
        new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'POST',
                url: `https://kroki.io/${kind}/svg`,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
                data: source,
                onload: (r) => {
                    if (r.status >= 200 && r.status < 300 && r.responseText.includes('<svg')) {
                        resolve(r.responseText);
                    } else {
                        reject(new Error(`HTTP ${r.status}: ${r.responseText.slice(0, 200)}`));
                    }
                },
                onerror: (e) => reject(new Error(e?.error || 'Network error calling kroki.io'))
            });
        });

    const renderBlock = async (block) => {
        const detected = detectDiagram(block);
        if (!detected) return;

        const sig = hashStr(detected.kind + '::' + detected.code);
        if (block.dataset.krokiSig === sig) return;
        block.dataset.krokiSig = sig;

        let box = block.querySelector(':scope > .kroki-render-box');
        if (!box) {
            box = document.createElement('div');
            box.className = 'kroki-render-box';
            box.style.cssText =
                'margin-top:8px;padding:12px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;overflow-x:auto;text-align:center;';
            block.appendChild(box);
        }

        box.innerHTML = `<span style="font-size:12px;color:#64748b;">Rendering ${detected.kind} via Kroki...</span>`;

        try {
            const svgText =
                detected.kind === 'svg'
                    ? detected.code
                    : await fetchKroki(detected.kind, detected.code);

            const blobUrl = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
            const img = document.createElement('img');
            img.src = blobUrl;
            img.style.cssText = 'max-width:100%;height:auto;display:block;margin:0 auto;';
            box.innerHTML = '';
            box.appendChild(img);
        } catch (err) {
            box.innerHTML = `<pre style="color:#e11d48;font-size:12px;text-align:left;white-space:pre-wrap;margin:0;">Kroki error: ${err.message}</pre>`;
        }
    };

    const run = () => document.querySelectorAll('.notion-code-block').forEach(renderBlock);

    let t = null;
    new MutationObserver(() => {
        clearTimeout(t);
        t = setTimeout(run, 600);
    }).observe(document.body, { childList: true, subtree: true });

    setTimeout(run, 1500);
})();
