// import fetch from 'node-fetch'; // native fetch in Node 18+

async function runTest() {
    const BASE_URL = 'http://localhost:8787';
    const ADMIN_TOKEN = 'dev-token';

    console.log("1. Sending collect request...");
    const collectRes = await fetch(`${BASE_URL}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            entries: [
                {
                    pageHost: "test.com",
                    linkHref: "https://judol-site.com",
                    linkText: "Main Slot Gacor",
                    containerClass: "ad-banner",
                    score: 5
                }
            ]
        })
    });
    console.log("Collect response:", await collectRes.json());

    console.log("2. Sending flush request...");
    const flushRes = await fetch(`${BASE_URL}/admin/flush`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-admin-token': ADMIN_TOKEN
        },
        body: JSON.stringify({ batchSize: 10 })
    });
    const flushData = await flushRes.json();
    console.log("Flush response:", flushData);
}

runTest().catch(console.error);
