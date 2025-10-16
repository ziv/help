import {OrcaClient} from "./client";
import {MongoClient} from "mongodb";
import {snakeCase} from "text-case";

// process 1: read data into a queue
// process 2: read from the queue, enrich and write to mongo

const TOKEN = "Token aHR0cHM6Ly9hcHAuZXUub3JjYXNlY3VyaXR5LmlvfHx3cjVUMmRxUWloQUZkMjRkbjZkSW80SHhKdnBrVWhmZg==";
const BASE_URL = "https://app.eu.orcasecurity.io/api/serving-layer/query";

const client = new OrcaClient(TOKEN, BASE_URL);
const mongo = new MongoClient('mongodb://localhost:27017');

export function flattenObject(obj: Record<string, any>): Record<string, unknown> {
    const flat: Record<string, unknown> = {
        id: obj.id,
        type: obj.type,
        name: obj.name,
        cluster_unique_id: obj.cluster_unique_id,
        asset_unique_id: obj.asset_unique_id
    };
    for (const [k, v] of Object.entries(obj.data)) {
        flat[snakeCase(k)] = (v as { value: unknown }).value;
    }
    return flat as Record<string, unknown>;
}

// todo add indexes to mongo collection for faster queries

async function collectInventory() {
    let page = 0;

    while (true) {
        // flatten inventory data
        const res = await client.queryInventory(page++);

        if (!res || !res.data || res.data.length === 0) {
            console.log("No more inventories");
            break;
        }

        const items = [];
        for (const item of res.data) {
            items.push(flattenObject(item));
        }
        // save the last batch
        await mongo.db('helm').collection('inventory').insertMany(items);
    }
}


async function collectAllerts() {
    let page = 0;

    while (true) {
        const res = await client.queryAlerts(page++);


        if (!res || !res.data || res.data.length === 0) {
            console.log("No more alerts");
            break;
        }
        const items = [];
        for (const item of res.data) {
            // todo can use item here to keep reference to original data
            const flat = flattenObject(item);
            console.log(flat);
            items.push(flat);
        }
        // save the last batch
        await mongo.db('helm').collection('alerts').insertMany(items);
        // await new Promise(resolve => setTimeout(resolve, 666));
    }
}


async function createIndexes() {
    await mongo.db('helm').collection('alerts').createIndex({
        asset_unique_id: 1
    });
    await mongo.db('helm').collection('inventory').createIndex({
        asset_unique_id: 1
    });
}

async function main() {
    await mongo.connect();
    await collectInventory();
    await collectAllerts();
    await createIndexes();


    // for each alert find the corresponding inventory item and link them by asset_unique_id
    const alerts = mongo.db('helm').collection('alerts');
    const inventory = mongo.db('helm').collection('inventory');
    const results = mongo.db('helm').collection('results');

    for await (const item of alerts.find({})) {
        // todo cover all cases (fallback to other fields if asset_unique_id is missing)
        const inv = await inventory.findOne({asset_unique_id: item.asset_unique_id});
        // nothing found, try another way
        if (!inv) {
            // todo search by other fields
            continue;
        }

        // normalize document
        await results.insertOne({
            alert_id: item.id,
            // "alert_id": "orca-883109",
            // "alert_title": "API Gateway is publicly accessible",
            // "severity": "hazardous",
            // "risk_level": "medium",
            // "cloud_account_id": "ba6afc82-85eb-4cae-abde-5ac6faee3d0c",
            // "asset_unique_id": "AwsApiGatewayEndpoint_533267203958_e739eb76-2953-e592-0ca1-8fee4fc4d5ed",
            // "asset_name": "PetStore",
            // "asset_type": "AwsApiGatewayEndpoint",
            // "asset_exposure": "public_facing",
            // "is_internet_facing": true,
            // "asset_region": "us-east-1",
            // "mitre_technique": "Data from Information Repositories (T1213)",
            // "compliance_tags": ["SOC 2", "NIST 800-53 (Rev 5)", "ISO 27001 2022"],
            // "synced_at": "2025-07-16T12:34:56Z",
            // "source": "orca"
        });
    }


    await mongo.close();


    process.exit(0);
}


main();
