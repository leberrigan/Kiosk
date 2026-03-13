const antennas = [
    {
        port: 11,
        type: "yagi",
        elements: 9,
        direction: 150,
        frequency: 166.380,
        label: ''
    },
    {
        port: 2,
        type: "yagi",
        elements: 9,
        direction: 220,
        frequency: 166.380,
        label: ''
    },
    {
        port: 3,
        type: "yagi",
        elements: 9,
        direction: 10,
        frequency: 166.380,
        label: ''
    }
]

var antennaSVG = false;


var BURSTS_FILE = "flexdash/assets/bursts.csv"
var datafilesLog = {}

const antennaColors = {
    light: {
        "default": "#4A9Eff",
        "pulse": "#e6ec74",
        "bad": "#d27c7c",
        "tag": "#abef0f"
    },
    dark: {
        "default": "#ad1625",
        "pulse": "#2196f3",
        "bad": "#ec7422",
        "tag": "#4caf50"
    }
}

var theme = "light";



const socket = io(window.location.origin, {
    path: '/fd/'
});

var detections = []

var hits = []
var pulses = []
var tags = []
var tagDeployments = []
var species = []
var feed = false;

var initialized = false;

var datafeed = [];

socket.on('connect', () => console.log('Connected to SensorGnome!'));

socket.on('set', (path, value) => {
    if (!initialized) datafeed.push([path, value])
    else processPipedData(path, value)
});

function processPipedData(path, value) {
    
    if (path === 'detection_log') {
        parseDetections(value);
    }
    if (path === 'burst') {
        gotBurst(value)
    }
}


setTimeout(init, 500)

async function init() {
    createAntennaDiagram()
    initDataFeed()
    await getTagDeployments()
    await getBurstsFile()
    initialized = true;
    if (datafeed.length > 0) {
        datafeed.forEach(([path, value]) => processPipedData(path, value))
    }
    datafeed = [];
}

async function getBurstsFile() {
    data = await loadCSV(BURSTS_FILE);
    // 11,1773348367.1703,17,3.973,0.004,0.010,-62.410,0.445,1.210,-81.837,0.17313,19.428,0,4,1
    hits = data.map(d => {
        return {
            port: d[0],
            ts: parseFloat(d[1]),
            mfgID: d[2],
            freq: parseFloat(d[3]),
        //    sdfreq: d[4],
        //    ???: d[5],
            sig: parseFloat(d[6]),
            //sigSD: d[7],
            //???: d[8],
            noise: parseFloat(d[9]),
            //???: d[10],
            snr: parseFloat(d[11]),
            //???: d[12],
            //???: d[13],
            //???: d[14],
        }
    })
    identifyTags(true)
}

function initDataFeed() {
    var feedContainer = document.getElementById("detection-feed")
    if (!feedContainer) {
        feedContainer = document.createElement("div");
        feedContainer.setAttribute("id","detection-feed")
        document.getElementById("app").append(feedContainer)
    }
    feed = new DetectionFeed("detection-feed", {
        speciesImages: {
            "Red Knot": "/assets/images/red-knot.jpg",
            "Dunlin":   "/assets/images/dunlin.jpg",
            // ...
        }
    });
}

function createAntennaDiagram() {
    var diagramContainer = document.getElementById("antenna-diagram")
    if (!diagramContainer) {
        diagramContainer = document.createElement("div");
        diagramContainer.setAttribute("id","antenna-diagram")
        document.getElementById("app").append(diagramContainer)
    }
    diagramContainer.innerHTML = drawAntennaArray(antennas);

    antennaSVG = document.querySelector("#antenna-diagram svg")
    
    antennas.forEach(d => clearAntenna(antennaSVG, d.port, antennaColors[theme].default));

}


function gotBurst(data) {

    var burst = {
        port: data.info[0],
        ts: parseFloat(data.info[1]),
        id: data.info[2],
        sig: parseFloat(data.meanSig),
        freq: parseFloat(data.meanFreq),
        snr: parseFloat(data.minSnr),
        noise: parseFloat(data.meanNoise)
    }
    console.log("Got a burst: ", burst)
    hits.push(burst)

    flashAntenna(antennaSVG, burst.port, antennaColors[theme].tag, antennaColors[theme].default)

    identifyTags()
}
function parseDetections(detectionsString) {
    
    const detectionsArr = detectionsString.split("\n").map( d => d.split(" ") )    
    const lastTS = detections.length > 0 ? detections[detections.length - 1][2] : new Date().toTimeString().split(" ")[0];
    const newDetections = detectionsArr.filter( d => d[2] > lastTS )
    if (newDetections.length > 0)
        highlightDetections(newDetections)
    console.log(newDetections)

}

function highlightDetections(newDetections) {

    newDetections.filter(d => d[0] == "PLS").forEach(d => {
        const port = parseInt(d[1].replace(/[A-z]*/g, ""))
        flashAntenna(antennaSVG, port, antennaColors[theme].pulse, antennaColors[theme].default)
    });

    
    newDetections.filter(d => d[0] == "TAG").forEach(d => {
        const port = d[1].replace(/[A-z]*/g, "")
        flashAntenna(antennaSVG, port, antennaColors[theme].tag, antennaColors[theme].default)
    });

}

const TAG_DEPLOYMENTS_URL = 'flexdash/assets/tag-deployments.json'

const REMOTE_TAG_DEPLOYMENTS_URL = 'https://motus.b-cdn.net/data/dashboard/tagDeployments.json?';
const REMOTE_TAGS_URL            = 'https://motus.b-cdn.net/data/dashboard/tags.json?';
const REMOTE_SPECIES_URL         = 'https://motus.b-cdn.net/data/dashboard/species.json?';


var test = await getData("flexdash/assets/primeIntervals.json")

async function getTagMetadata( ) {


    console.log('Loading Motus tag deployments from remote network...');
    try {
        const [tags, tagDeps, species] = await Promise.all([
            getData(REMOTE_TAGS_URL, true, 'tagID'),
            getData(REMOTE_TAG_DEPLOYMENTS_URL, true, 'tagDeployID'),
            getData(REMOTE_SPECIES_URL, true, 'speciesID'),
        ]);

        const tsYesterday = (Date.now() / 1e3) - 24 * 60 * 60;

        console.log(`get tag metadata: Loaded ${tags.size} tags.`);
        console.log(`get tag metadata: Loaded ${tagDeps.size} deployments.`);
        console.log(`get tag metadata: Loaded ${species.size} species.`);

        return [...tagDeps.values()]
            .filter(d => d.tsStart != null && d.tsEnd > tsYesterday)
            .map(d => {
                const tag = typeof d.tagID     === 'number' ? tags.get(d.tagID)        : null;
                const sp  = typeof d.speciesID === 'number' ? species.get(d.speciesID) : null;
                return {
                    ...d,
                    mfgID:      tag?.mfgID         ?? false,
                    lifespan:   tag?.lifespan      ?? false,
                    tagBI:      tag?.burstInterval ?? false,
                    model:      tag?.model         ?? false,
                    projectID:  tag?.projectID     ?? false,
                    frequency:  tag?.frequency     ?? false,
                    english:    sp?.english        ?? false,
                    scientific: sp?.scientific     ?? false,
                };
            });
         

    } catch (error) {
        console.error('Kiosk: Failed to load tag deployments:', error.message);
    }
    
    return []
}
async function getData( URL, map = false, idKey ) {
    if (typeof URL !== "string") {
        throw new Error(`URL must be a string`);
    }
    try {
        let response = await fetch(URL)
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }
        let data = await response.json()
        console.log(`Get data: loaded ${data?.length || data?.results?.length} records`)
        if (map && typeof idKey == "string") {
            data = new Map((data.results || []).map(obj => [obj[idKey], obj]))
        }
        console.log(`Get data: data = `, data)
        return data
    } catch (error) {
        console.error("Fetch error:", error.message);
        return false
    }
}

async function getTagDeployments() {
    if (await hasInternet()) {
        tagDeployments = await getTagMetadata();
    } else {
        tagDeployments = await getData( TAG_DEPLOYMENTS_URL );
    }
}
function identifyTags( loadAll = false ) {
    if (hits.length === 0) return;
 
    // Always send the latest hit immediately so it appears in the feed right away.
    // If we don't have deployment metadata yet, it shows as "Unidentified tag"
    // and will be updated in place once a second hit resolves the interval.
    const latestHit = hits[hits.length - 1];
    
    console.log("hits.length = ", hits.length)
    if (tagDeployments?.length > 0 && hits.length > 1) {
        detections = matchHitsToDeployments(hits, tagDeployments);
        const latest = detections[detections.length - 1];
 
        console.log("detections[0].deploymentID = ", detections[0].deploymentID)

        if (loadAll) {
            detections.forEach( (d) => feed.addHit(d) );
        } else {
            // If this is only the second hit, also send the first one now that it's matched
            if (detections.length === 2) {
                feed.addHit(detections[0]);
            }
    
            feed.addHit(latest);
        }
    } else {
        // First hit or no metadata yet — add unmatched so it appears immediately
        feed.addHit({
            ...latestHit,
            deploymentID: 'UNMATCHED',
            species: null,
            scientific: null,
            mfgID: String(latestHit.id),
        });
    }
}


function calculateIntervals(data) {
    for (var i = 0; i< data.length; i++) {
        if (i == 0)
            data[i].interval = 0
        else
            data[i].interval = data[i].ts - data[i-1].ts
    }
    return data;
}

var hits2 = new Map()


async function hasInternet(timeout = 3000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        await fetch("https://www.google.com/favicon.ico", {
            mode: "no-cors",
            signal: controller.signal,
        });
        return true;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}


function matchHitsToDeployments(hits, tagDeployments) {

    // Step 1: group hits by transmitterID and sort by timestamp
    const hitsByTransmitter = new Map();
    for (const hit of hits) {
        if (!hitsByTransmitter.has(hit.id)) {
            hitsByTransmitter.set(hit.id, []);
        }
        hitsByTransmitter.get(hit.id).push(hit);
    }
    for (const [id, group] of hitsByTransmitter) {
        group.sort((a, b) => a.ts - b.ts);
    }

    // Step 2: for each transmitterID, estimate the burst interval from gaps
    const estimatedIntervals = new Map();
    for (const [id, group] of hitsByTransmitter) {

        // Get candidate intervals from deployments with this transmitterID
        const candidates = tagDeployments
            .filter(d => d.mfgID === id)
            .map(d => d.tagBI)
            .filter(bi => typeof bi === 'number');

        if (candidates.length === 0) continue;

        // Compute gaps in seconds between consecutive hits
        const gaps = [];
        for (let i = 1; i < group.length; i++) {
            const gap = group[i].ts - group[i-1].ts;
            if (gap >= 0.5) gaps.push(gap); // ignore sub-second gaps (same ping)
        }

        if (gaps.length < 1) continue;

        // Score each candidate interval against the observed gaps
        // A gap is explained by a candidate if it's close to an integer multiple
        const TOLERANCE = 0.05; // seconds
        const scores = candidates.map(candidate => {
            const matches = gaps.filter(gap => {
                const remainder = gap % candidate;
                const folded    = Math.min(remainder, candidate - remainder);
                return folded <= TOLERANCE;
            });
            return { candidate, score: matches.length / gaps.length };
        });

        const best = scores.reduce((a, b) => a.score > b.score ? a : b);
        if (best.score > 0) {
            estimatedIntervals.set(id, best.candidate);
        }
    }

    console.log("Estimated intervals:",estimatedIntervals)
    hits2 = estimatedIntervals

    // Step 3: match each hit to a deployment using transmitterID + interval
    return hits.map(hit => {
        const estimatedInterval = estimatedIntervals.get(hit.id);

        const match = tagDeployments.find(d => {
            const idMatch       = d.mfgID === hit.id;
            const intervalMatch = estimatedInterval != null && d.tagBI === estimatedInterval;
            const ts            = hit.ts;
            const dateMatch     = d.tsStart != null && d.tsEnd != null
                                    && ts >= d.tsStart && ts <= d.tsEnd;
            return idMatch && intervalMatch && dateMatch;
        });

        return {
            ...hit,
            estimatedInterval: estimatedInterval    ?? null,
            deploymentID:      match?.tagDeployID   ?? 'UNMATCHED',
            species:           match?.english       ?? null,
            scientific:        match?.scientific    ?? null,
            projectID:         match?.projectID     ?? null,
            mfgID:             hit.mfgID            ?? null,
            frequency:         match?.frequency     ?? null,
            dfreq:             hit?.freq            ?? false,
            test:              match?.test          ?? null,
            model:             match?.model         ?? null,
            lifespan:          match?.lifespan      ?? null,
            tsStart:           match?.tsStart       ?? null,
        };
    });
}
async function loadCSV(url, hasHeader = false) {
    console.log("Fetching URL: ", url)
    const response = await fetch(url);
    const text     = await response.text();

    if (!hasHeader) return text.trim().split('\n').map( row => row.split(",") )

    const [headerLine, ...rows] = text.trim().split('\n');
    const headers = headerLine.split(',');

    return rows.map(row => {
        const values = row.split(',');
        return Object.fromEntries(headers.map((h, i) => [h.trim(), values[i]?.trim()]));
    });
}
