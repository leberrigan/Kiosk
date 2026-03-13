/**
 * DetectionFeed.js
 *
 * A self-contained detection feed widget.
 * Injects its own styles and renders into a container element you provide.
 *
 * Usage:
 *   const feed = new DetectionFeed("feed-container");
 *   feed.addHit(hit);
 *
 * Expected hit shape:
 *   {
 *     deploymentID:   string | number,
 *     deployment:     object,   // matched deployment from tagDeployments
 *     timestamp:      Date | string,
 *     antennaID:      string,
 *     signalStrength: number,   // dBm e.g. -75
 *   }
 */

class DetectionFeed {

  constructor(containerId, options = {}) {
    this.container = document.getElementById(containerId);
    if (!this.container) throw new Error(`DetectionFeed: no element found with id "${containerId}"`);

    this.options = {
      speciesImages: {},  // optional map of { "Species Name": "https://..." }
      ...options,
    };

    this.entries   = new Map(); // keyed by deploymentID
    this.totalHits = 0;

    this._injectStyles();
    this._buildChrome();

    setInterval(() => this._refreshElapsed(), 10000);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  addHit(hit) {
    const key      = hit.deploymentID;
    const existing = this.entries.get(key);

    this.entries.set(key, {
      deployment:     {
        species: hit.species ? (hit.mfgID == "732" ? "Beacon tag" : hit.species) : "Test tag",
        scientific: hit.scientific,
        test: hit.test,
        tagBI: hit.tagBI,
        projectID: hit.projectID,
        mfgID: hit.mfgID,
        model: hit.model,
        frequency: hit.frequency,
      },
      lastSeen:       new Date(hit.ts * 1e3),
      count:          (existing?.count ?? 0) + 1,
      antennaID:      hit.port,
      signalStrength: hit.sig ?? -80,
      snr: hit.snr ?? -80,
      noise: hit.noise ?? -80,
    });

    this.totalHits++;
    this._render(key);
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  _buildChrome() {
    this.container.classList.add("df-root");
    this.container.innerHTML = `
      <div class="df-header">
        <div>
          <h1 class="df-title">Detection Feed</h1>
          <p class="df-subtitle">LIVE · MOTUS WILDLIFE TRACKING</p>
        </div>
        <div class="df-stats">
          <div class="df-stat">
            <div class="df-stat-value" id="df-stat-tags">0</div>
            <div class="df-stat-label">TAGS ACTIVE</div>
          </div>
          <div class="df-stat">
            <div class="df-stat-value" id="df-stat-hits">0</div>
            <div class="df-stat-label">TOTAL HITS</div>
          </div>
        </div>
      </div>
      <div class="df-list" id="df-list">
        <div class="df-empty" id="df-empty">AWAITING DETECTIONS...</div>
      </div>
    `;

    this._list     = this.container.querySelector("#df-list");
    this._statTags = this.container.querySelector("#df-stat-tags");
    this._statHits = this.container.querySelector("#df-stat-hits");
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  _render(updatedKey) {
    this._statTags.textContent = this.entries.size;
    this._statHits.textContent = this.totalHits;

    const empty = this.container.querySelector("#df-empty");
    if (empty) empty.remove();

    const sorted = [...this.entries.entries()]
      .sort((a, b) => b[1].lastSeen - a[1].lastSeen);

    sorted.forEach(([key, entry], index) => {
      let card = this._list.querySelector(`[data-key="${key}"]`);

      if (!card) {
        card = this._createCard(key, entry);
        this._list.prepend(card);
      } else {
        this._updateCard(card, entry);
      }

      const current = this._list.children[index];
      if (current !== card) this._list.insertBefore(card, current);

      if (key === updatedKey) {
        card.classList.remove("df-is-new");
        void card.offsetWidth;
        card.classList.add("df-is-new");
        setTimeout(() => card.classList.remove("df-is-new"), 1500);
      }
    });
  }

  _createCard(key, entry) {
    const card = document.createElement("div");
    card.className = "df-card";
    card.dataset.key = key;
    card.innerHTML = this._cardHTML(entry);
    return card;
  }

  _updateCard(card, entry) {
    const count = card.querySelector(".df-tally-count");
    count.textContent = entry.count;
    count.classList.toggle("df-high", entry.count > 10);
    card.querySelector(".df-tally-clock").textContent   = this._formatTime(entry.lastSeen);
    card.querySelector(".df-tally-elapsed").textContent = this._formatElapsed(entry.lastSeen);
    card.querySelector(".df-signal-bars").innerHTML     = this._signalBarsHTML(entry.signalStrength);
    card.querySelector("[data-field='antennaID']").textContent = entry.antennaID;
  }

  _cardHTML(entry) {
    const { deployment, lastSeen, count, antennaID, signalStrength } = entry;
    const test   = deployment.test || false;
    const imgSrc = deployment.species
      ? (this.options.speciesImages[deployment.species] ?? null)
      : null;

    return `
      <div class="df-card-image ${test ? "df-test" : ""}">
        ${imgSrc
          ? `<img src="${imgSrc}" alt="${deployment.species}">`
          : `<span class="df-placeholder">${test ? "🔧" : "🐦"}</span>`}
      </div>
      <div class="df-card-body">
        <div class="df-card-title">
          <span class="df-species ${test ? "df-test" : ""}">
            ${test ? "Test Tag" : deployment.species ?? "Unknown"}
          </span>
          ${!test && deployment.scientific
            ? `<span class="df-scientific">${deployment.scientific}</span>`
            : ""}
        </div>
        <div class="df-meta">
          ${this._metaItems([
            ["ID",       deployment.mfgID],
            ["Interval", deployment.tagBI != null ? `${deployment.tagBI}s` : null],
            ["Freq",     deployment.frequency   != null ? `${deployment.frequency} MHz` : null],
            ["Project",  deployment.projectID],
            ["Antenna",  `<span data-field="antennaID">${antennaID}</span>`],
            ["Model",    deployment.model],
          ])}
        </div>
      </div>
      <div class="df-tally">
        <div>
          <div class="df-tally-count ${count > 10 ? "df-high" : ""}">${count}</div>
          <div class="df-tally-label">DETECTIONS</div>
        </div>
        <div class="df-tally-time">
          ${this._signalBarsHTML(signalStrength)}
          <span class="df-tally-clock">${this._formatTime(lastSeen)}</span>
          <span class="df-tally-elapsed">${this._formatElapsed(lastSeen)}</span>
        </div>
      </div>
    `;
  }

  _metaItems(pairs) {
    return pairs
      .filter(([, val]) => val != null && val !== false)
      .map(([label, val]) =>
        `<span class="df-meta-item"><span class="df-meta-label">${label}</span>${val}</span>`
      ).join("");
  }

  _signalBarsHTML(strength) {
    const level = strength > -70 ? 4 : strength > -80 ? 3 : strength > -90 ? 2 : 1;
    return [1, 2, 3, 4].map(i =>
      `<div class="df-bar ${i <= level ? "df-bar-active" : ""}" style="height:${i * 3 + 2}px"></div>`
    ).join("");
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  _refreshElapsed() {
    for (const [key, entry] of this.entries) {
      const card = this._list.querySelector(`[data-key="${key}"]`);
      if (card) card.querySelector(".df-tally-elapsed").textContent = this._formatElapsed(entry.lastSeen);
    }
  }

  _isTestTag(d) {
    return !d.english || d.projectID === "TEST";
  }

  _formatTime(date) {
    return date.toLocaleTimeString("en-CA", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  _formatElapsed(date) {
    const s = Math.floor((Date.now() - date.getTime()) / 1000);
    if (s < 60)   return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    return `${Math.floor(s / 3600)}h ago`;
  }

  // ---------------------------------------------------------------------------
  // Styles (injected once into <head>)
  // ---------------------------------------------------------------------------

  _injectStyles() {
    if (document.getElementById("df-styles")) return;
    const style = document.createElement("style");
    style.id = "df-styles";
    style.textContent = `
      @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Space+Mono:ital,wght@0,400;0,700;1,400&display=swap');

      .df-root {
        background: #0b1220;
        font-family: 'Space Mono', monospace;
        padding: 28px 24px;
        color: #c8d8e8;
        box-sizing: border-box;
      }
      .df-root *, .df-root *::before, .df-root *::after { box-sizing: border-box; }

      /* Header */
      .df-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 28px; }
      .df-title  { font-family: 'Playfair Display', serif; font-size: 22px; font-weight: 700; letter-spacing: -0.3px; margin: 0; color: #e8f0f8; }
      .df-subtitle { margin-top: 5px; font-size: 9px; color: rgba(160,190,220,0.4); letter-spacing: 0.18em; }

      /* Stats */
      .df-stats { display: flex; gap: 24px; }
      .df-stat  { text-align: right; }
      .df-stat-value { font-family: 'Playfair Display', serif; font-size: 26px; font-weight: 700; color: #3ddc84; line-height: 1; }
      .df-stat-label { font-size: 8px; color: rgba(160,190,220,0.35); margin-top: 3px; letter-spacing: 0.14em; }

      /* Feed list */
      .df-list  { display: flex; flex-direction: column; gap: 6px; }
      .df-empty { text-align: center; padding: 60px 20px; color: rgba(160,190,220,0.2); font-size: 11px; letter-spacing: 0.18em; }

      /* Cards */
      .df-card {
        display: flex; align-items: stretch;
        border-radius: 4px; overflow: hidden;
        border: 1px solid rgba(80,120,180,0.15);
        background: rgba(15,25,45,0.7);
        transition: border-color 0.5s ease, background 0.5s ease;
      }
      .df-card.df-is-new {
        background: rgba(61,220,132,0.05);
        border-color: rgba(61,220,132,0.35);
        animation: df-slide-in 0.4s cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes df-slide-in {
        from { opacity: 0; transform: translateY(-10px); }
        to   { opacity: 1; transform: translateY(0); }
      }

      /* Card image */
      .df-card-image {
        width: 84px; min-width: 84px; position: relative; overflow: hidden;
        display: flex; align-items: center; justify-content: center;
        background: rgba(40,70,120,0.25);
        border-right: 1px solid rgba(80,120,180,0.12);
      }
      .df-card-image.df-test { background: rgba(80,60,20,0.3); }
      .df-card-image img { width: 100%; height: 100%; object-fit: cover; opacity: 0.75; filter: saturate(0.8); }
      .df-card-image::after {
        content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 36px;
        background: linear-gradient(transparent, rgba(10,18,35,0.85));
      }
      .df-placeholder { font-size: 28px; opacity: 0.45; }

      /* Card body */
      .df-card-body { flex: 1; padding: 10px 14px; min-width: 0; }
      .df-card-title { display: flex; align-items: baseline; gap: 10px; margin-bottom: 6px; }
      .df-species {
        font-family: 'Playfair Display', serif; font-size: 14px; font-weight: 700;
        color: #ddeeff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .df-species.df-test { color: #c8a84a; }
      .df-scientific {
        font-size: 9px; color: rgba(140,170,210,0.4); font-style: italic;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: 0.03em;
      }

      .df-meta { display: flex; flex-wrap: wrap; gap: 4px 16px; }
      .df-meta-item { font-size: 9px; color: rgba(140,170,210,0.5); letter-spacing: 0.04em; }
      .df-meta-label { color: rgba(100,140,190,0.35); margin-right: 4px; text-transform: uppercase; }

      /* Tally */
      .df-tally {
        min-width: 86px; padding: 10px 14px;
        display: flex; flex-direction: column; align-items: flex-end; justify-content: space-between;
        border-left: 1px solid rgba(80,120,180,0.12);
      }
      .df-tally-count {
        font-family: 'Playfair Display', serif; font-size: 26px; font-weight: 700;
        line-height: 1; color: rgba(180,205,235,0.5); transition: color 0.3s;
      }
      .df-tally-count.df-high { color: #3ddc84; }
      .df-tally-label { font-size: 8px; color: rgba(120,160,210,0.25); margin-top: 2px; letter-spacing: 0.12em; }
      .df-tally-time { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
      .df-tally-clock   { font-size: 8px; color: rgba(140,170,210,0.35); letter-spacing: 0.05em; }
      .df-tally-elapsed { font-size: 8px; color: rgba(61,220,132,0.55); letter-spacing: 0.05em; }

      /* Signal bars */
      .df-signal-bars { display: flex; align-items: flex-end; gap: 2px; height: 13px; margin-bottom: 2px; }
      .df-bar { width: 3px; border-radius: 1px; background: rgba(80,120,180,0.2); transition: background 0.3s; }
      .df-bar.df-bar-active { background: #5b8fd4; }
    `;
    document.head.appendChild(style);
  }
}