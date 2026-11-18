#!/usr/bin/env node

function parseArgs(argv) {
    const args = {
        baseUrl: "http://127.0.0.1:8081/v1",
        model: "local-embed",
        input: null,
    }

    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i]
        const next = () => {
            if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`)
            i += 1
            return argv[i]
        }

        if (arg === "--base-url") args.baseUrl = next()
        else if (arg === "--model") args.model = next()
        else if (arg === "--input" || arg === "-i") args.input = next()
        else if (arg === "--help" || arg === "-h") {
            console.log(
                `Usage: embed.mjs [options]\n\nOptions:\n  --base-url URL  OpenAI-compatible base URL [${args.baseUrl}]\n  --model NAME    Model alias [${args.model}]\n  --input TEXT    Text to embed; if omitted, starts interactive mode\n`,
            )
            process.exit(0)
        } else {
            throw new Error(`Unknown argument: ${arg}`)
        }
    }

    return args
}

function embeddingsUrl(baseUrl) {
    return `${baseUrl.replace(/\/$/, "")}/embeddings`
}

async function embed({ baseUrl, model, input }) {
    const url = embeddingsUrl(baseUrl)
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, input }),
    })

    const text = await response.text()
    let payload
    try {
        payload = JSON.parse(text)
    } catch {
        throw new Error(`Non-JSON response from ${url}:\n${text}`)
    }

    if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}:\n${JSON.stringify(payload, null, 2)}`)
    }

    const vector = payload?.data?.[0]?.embedding
    if (!Array.isArray(vector)) {
        throw new Error(`Unexpected response:\n${JSON.stringify(payload, null, 2)}`)
    }

    return {
        model: payload.model,
        dimensions: vector.length,
        first: vector.slice(0, 8),
        norm: Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)),
    }
}

function prompt(question) {
    process.stdout.write(question)
    process.stdin.resume()
    return new Promise((resolve) => {
        process.stdin.once("data", (data) => {
            resolve(data.toString("utf8"))
        })
    })
}

function printResult(result) {
    console.log(JSON.stringify(result, null, 2))
}

async function interactive(args) {
    console.log(`Embedding endpoint: ${args.baseUrl}`)
    console.log("Type /exit or Ctrl-D to quit.\n")

    process.stdin.setEncoding("utf8")

    while (true) {
        const raw = await prompt("text> ")
        if (raw === "") break

        const input = raw.trim()
        if (!input) continue
        if (input === "/exit" || input === "/quit") break

        try {
            const result = await embed({ ...args, input })
            printResult(result)
            console.log()
        } catch (error) {
            console.error(`\n${error.message}\n`)
        }
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2))

    if (args.input === null) {
        await interactive(args)
        return
    }

    const result = await embed(args)
    printResult(result)
}

main().catch((error) => {
    console.error(error.message)
    process.exit(1)
})
