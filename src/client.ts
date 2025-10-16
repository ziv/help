export type Query = {
    query: {
        models: string[];
        type: 'object_set';
        with: object;
    };

    limit: number;
    start_at_index: number;
    get_results_and_count: boolean;
    use_cache: boolean;
    max_tier: number;
};


/**
 * Simple retry mechanism for async functions
 */
export async function retry<T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> {
    try {
        return await fn();
    } catch (err) {
        if (retries === 0) {
            throw err;
        }
        // wait before retrying
        console.log('Retrying...', {retries, err});
        await new Promise(resolve => setTimeout(resolve, delay));
        return retry(fn, retries - 1, delay);
    }
}


export class OrcaClient {
    init: RequestInit;

    constructor(readonly token: string,
                readonly baseurl: string) {
        this.init = {
            method: 'POST',
            headers: {
                "Authorization": token,
                "Content-Type": "application/json"
            }
        }
    }


    async post<T>(body: any): Promise<T> {
        const start = process.hrtime();
        const inner = async () => {
            const init = {
                ...this.init,
                body: JSON.stringify(body)
            }
            const res = await fetch(this.baseurl, init);
            if (!res.ok) {
                throw new Error(res.statusText);
            }
            return await res.json() as Promise<T>;
        }
        const ret = await retry(inner);
        const end = process.hrtime(start);
        console.log(`Request took ${end[0]}s and ${end[1] / 1e6}ms`);
        return ret;
    }

    async queryAlerts(page = 0, limit = 10): Promise<{ data: any[] }> {
        // todo the query should come as an argument
        const q: Query = {
            query: {
                models: ["Alert"],
                type: "object_set",
                with: {
                    operator: "and",
                    type: "operation",
                    values: [
                        {
                            key: "Category",
                            values: [],
                            type: "str",
                            operator: "exists",
                        },
                        {
                            keys: ["CloudAccount"],
                            models: ["CloudAccount"],
                            type: "object",
                            operator: "has",
                            with: {
                                key: "CloudProviderId",
                                values: ["798633310735"],
                                type: "str",
                                operator: "in"
                            }
                        }
                    ]
                }
            },
            limit,
            start_at_index: page * limit,
            get_results_and_count: false,
            use_cache: true,
            max_tier: 2
        }
        return this.post<{ data: any[] }>(q);
    }

    async queryInventory(page = 0, limit = 10): Promise<{ data: any[] }> {
        const q: Query = {
            query: {
                models: ["Inventory"],
                type: "object_set",
                with: {
                    operator: "and",
                    type: "operation",
                    values: [
                        {
                            keys: ["CloudAccount"],
                            models: ["CloudAccount"],
                            type: "object",
                            operator: "has",
                            with: {
                                key: "CloudProviderId",
                                values: ["798633310735"],
                                type: "str",
                                operator: "in"
                            }
                        },
                    ]
                }
            },
            limit,
            start_at_index: page * limit,
            get_results_and_count: false,
            use_cache: true,
            max_tier: 2
        }
        return this.post<{ data: any[] }>(q);

    }
}