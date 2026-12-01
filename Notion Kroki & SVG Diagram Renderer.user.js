// ==UserScript==
// @name         Notion Kroki & SVG Diagram Renderer
// @namespace    https://kroki.io/
// @version      1.0.0
// @description  Renders Mermaid, Graphviz, D2, PlantUML, and raw SVG code blocks inside Notion using Kroki POST API
// @match        https://www.notion.so/*
// @match        https://notion.so/*
// @grant        GM_xmlhttpRequest
// @connect      kroki.io
// ==/UserScript==

(function () {
    'use strict';

    const KROKI_LANG_MAP = {
        mermaid: 'mermaid',
        graphviz: 'graphviz',
        dot: 'graphviz',
        plantuml: 'plantuml',
        d2: 'd2',
        pikchr: 'pikchr',
        svgbob: 'svgbob'
    };

    const hashCode = (str) => {
        let h = 0;
        for (let i = 0; i < str.length; i++) {
            h = ((h << 5) - h + str.charCodeAt(i)) | 0;
        }
        return String(h);
    };

    const getBlockInfo = (block) => {
        const langEl =
            block.querySelector('[role="button"]') ||
            block.querySelector('.notion-code-block > div:first-child');
        const codeEl =
            block.querySelector('code') ||
            block.querySelector('[data-content-editable-leaf="true"]');

        if (!codeEl) return null;

        const rawLang = (langEl ? langEl.innerText : '').trim().toLowerCase().split(/\s+/)[0];
        const code = (codeEl.innerText || '').trim();
        if (!code) return null;

        // Detect raw SVG even if Notion labeled it XML/HTML/Plain Text
        const isRawSvg = rawLang === 'svg' || (code.startsWith('<svg') && code.endsWith('</svg>'));
        const krokiType = KROKI_LANG_MAP[rawLang];

        if (!isRawSvg && !krokiType) return null;
        return { isRawSvg, krokiType, code };
    };

    const svgToDataUri = (svgText) => {
        const encoded = btoa(unescape(encodeURIComponent(svgText)));
        return `data:image/svg+xml;base64,${encoded}`;
    };

    const fetchKrokiSvg = (type, source) =>
        new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'POST',
                url: `https://kroki.io/${type}/svg`,
                headers: {
                    'Content-Type': 'text/plain; charset=utf-8',
                    'Accept': 'image/svg+xml'
                },
                data: source,
                onload: (res) => {
                    if (res.status >= 200 && res.status < 300 && res.responseText.includes('<svg')) {
                        resolve(res.responseText);
                    } else {
                        reject(new Error(`Kroki HTTP ${res.status}: ${res.responseText}`));
                    }
                },
                onerror: (err) => reject(err)
            });
        });

    const renderBlock = async (block) => {
        const info = getBlockInfo(block);
        if (!info) return;

        const sig = hashCode((info.isRawSvg ? 'svg' : info.krokiType) + '::' + info.code);
        if (block.dataset.krokiSig === sig) return;
        block.dataset.krokiSig = sig;

        // Clean up any previous preview container
        let preview = block.querySelector(':scope > .kroki-notion-preview');
        if (!preview) {
            preview = document.createElement('div');
            preview.className = 'kroki-notion-preview';
            preview.style.cssText = [
                'margin-top: 8px',
                'padding: 12px',
                'background: #FFFFFF',
                'border: 1px solid #E2E8F0',
                'border-radius: 10px',
                'text-align: center',
                'overflow-x: auto'
            ].join(';');
            block.appendChild(preview);
        }

        // Toggle button to collapse/expand raw code
        let toggleBtn = block.querySelector(':scope > .kroki-toggle-btn');
        const codeContainer = block.querySelector(':scope > div:first-child');
        if (!toggleBtn) {
            toggleBtn = document.createElement('button');
            toggleBtn.className = 'kroki-toggle-btn';
            toggleBtn.textContent = 'Hide Code';
            toggleBtn.style.cssText = [
                'margin-top: 6px',
                'padding: 3px 10px',
                'font-size: 11px',
                'border-radius: 6px',
                'border: 1px solid #CBD5E1',
                'background: #F8FAFC',
                'color: #334155',
                'cursor: pointer'
            ].join(';');
            toggleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!codeContainer) return;
                const hidden = codeContainer.style.display === 'none';
                codeContainer.style.display = hidden ? '' : 'none';
                toggleBtn.textContent = hidden ? 'Hide Code' : 'Show Code';
            });
            block.insertBefore(toggleBtn, preview);
        }

        preview.innerHTML = '<span style="font-size:12px;color:#64748B;">Rendering diagram via Kroki...</span>';

        try {
            const svgText = info.isRawSvg
                ? info.code
                : await fetchKrokiSvg(info.krokiType, info.code);

            const img = document.createElement('img');
            img.src = svgToDataUri(svgText);
            img.alt = 'Kroki rendered diagram';
            img.style.cssText = 'max-width: 100%; height: auto; display: block; margin: 0 auto;';

            preview.innerHTML = '';
            preview.appendChild(img);
        } catch (err) {
            preview.innerHTML = `<div style="color:#E11D48;font-size:12px;text-align:left;white-space:pre-wrap;">Kroki render error: ${err.message}</div>`;
        }
    };

    const scanBlocks = () => {
        document.querySelectorAll('.notion-code-block').forEach(renderBlock);
    };

    let timer = null;
    const observer = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(scanBlocks, 500);
    });

    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(scanBlocks, 1200);
})();
