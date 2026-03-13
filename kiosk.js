const fs = require('fs');
const path = require('path');

const TAG_DEPLOYMENTS_URL = 'https://motus.b-cdn.net/data/dashboard/tagDeployments.json?';
const TAGS_URL            = 'https://motus.b-cdn.net/data/dashboard/tags.json?';
const SPECIES_URL         = 'https://motus.b-cdn.net/data/dashboard/species.json?';

const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;

class Kiosk {

    constructor(matron, outputDir) {
        this.outputPath     = `${outputDir}/tag-deployments.json`;
        this.tagDeployments = [];
        this.BURSTS_FILE    = `${outputDir}/bursts.csv`

        this.FILE_NAMES = {
            TAG_DEPLOYMENTS: 'tagDeployments.json',
            TAGS: 'tags.json',
            SPECIES: 'species.json'
        }
        this.REMOTE_PREFIX = 'https://motus.b-cdn.net/data/dashboard/'
        this.LOCAL_PREFIX = '';

        // Run immediately, then every 24 hours
        this.loadTagDeployments();
        setInterval(() => this.loadTagDeployments(), TWENTY_FOUR_HOURS);
        matron.emit()
    }

    async loadTagDeployments() {
        console.log('Kiosk: Loading Motus tag deployments...');
        try {
            const [tags, tagDeployments, species] = await Promise.all([
                this.fetchData(TAGS_URL,            'tagID'),
                this.fetchData(TAG_DEPLOYMENTS_URL, 'tagDeployID'),
                this.fetchData(SPECIES_URL,         'speciesID'),
            ]);

            const tsYesterday = (Date.now() / 1e3) - 24 * 60 * 60;

            this.tagDeployments = [...tagDeployments.values()]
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

            console.log(`Kiosk: Loaded ${this.tagDeployments.length} active deployments.`);
            this.saveToJson();

        } catch (error) {
            console.error('Kiosk: Failed to load tag deployments:', error.message);
        }
    }

    async fetchData(url, idField) {
        if (typeof url !== 'string') throw new Error('URL must be a string');
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP error: ${response.status}`);
        const data = await response.json();
        return new Map((data.results || []).map(obj => [obj[idField], obj]));
    }
    saveToJson() {
        if (!this.tagDeployments.length) {
            console.warn('Kiosk: No records to save.');
            return;
        }
        fs.mkdirSync(path.dirname(this.outputPath), { recursive: true });
        fs.writeFileSync(this.outputPath, JSON.stringify(this.tagDeployments, null, 2), 'utf8');
        console.log(`Kiosk: Saved to ${this.outputPath}`);
    }

    set(setting_path, value) {
        switch (setting_path) {
            case "burst":
                this.saveBurst(value)
                break;
        }
    }

    saveBurst(burst) {
        console.log("Kiosk: Writing new burst to log file")
        const line = `${burst.text}\n`;
        fs.appendFile(this.BURSTS_FILE, line, (err) => {
            if (err) console.error('Kiosk: Failed to write burst:', err);
        });
        }

    async getTagDeployments() {
        if (await hasInternet()) {
            tagDeployments = await getTagMetadata();
        } else {
            tagDeployments = await getData( TAG_DEPLOYMENTS_URL );
        }
    }
        
    async getTagMetadata( ) {
        
        USE_REMOTE = await hasInternet()

        if (await hasInternet()) {
            tagDeployments = await getTagMetadata();
        } else {
            tagDeployments = await getData( TAG_DEPLOYMENTS_URL );
        }

        console.log('Loading Motus tag deployments from remote network...');
        try {
            if (USE_REMOTE) {

            }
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
}

exports.Kiosk = Kiosk