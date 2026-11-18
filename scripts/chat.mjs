#!/usr/bin/env node

function parseArgs(argv) {
    const args = {
        baseUrl: "http://127.0.0.1:8080/v1",
        model: "local-chat",
        temperature: 0.7,
        system: "You are a concise local assistant running through llama.cpp.",
        stream: true,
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
        else if (arg === "--temperature") args.temperature = Number(next())
        else if (arg === "--system") args.system = next()
        else if (arg === "--stream") args.stream = true
        else if (arg === "--no-stream") args.stream = false
        else if (arg === "--help" || arg === "-h") {
            console.log(
                `Usage: chat.mjs [options]\n\nOptions:\n  --base-url URL       OpenAI-compatible base URL [${args.baseUrl}]\n  --model NAME         Model alias [${args.model}]\n  --temperature FLOAT  Sampling temperature [${args.temperature}]\n  --system TEXT        System prompt\n  --stream             Stream answer tokens as SSE chunks [default]\n  --no-stream          Wait for full answer before printing\n`,
            )
            process.exit(0)
        } else {
            throw new Error(`Unknown argument: ${arg}`)
        }
    }

    return args
}

function chatUrl(baseUrl) {
    return `${baseUrl.replace(/\/$/, "")}/chat/completions`
}

async function parseErrorResponse(response, url) {
    const text = await response.text()
    try {
        const payload = JSON.parse(text)
        return new Error(`HTTP ${response.status} from ${url}:\n${JSON.stringify(payload, null, 2)}`)
    } catch {
        return new Error(`HTTP ${response.status} from ${url}:\n${text}`)
    }
}

async function postChat({ baseUrl, model, messages, temperature }) {
    const url = chatUrl(baseUrl)
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            model,
            messages,
            temperature,
            stream: false,
        }),
    })

    const text = await response.text()
    let payload
    try {
        payload = JSON.parse(text)
    } catch {
        throw new Error(`Non-JSON response from ${url}:\n${text}`)
    }

    if (!response.ok) {
        throw await parseErrorResponse(new Response(text, { status: response.status }), url)
    }

    const content = payload?.choices?.[0]?.message?.content
    if (typeof content !== "string") {
        throw new Error(`Unexpected response:\n${JSON.stringify(payload, null, 2)}`)
    }

    return content
}

async function streamChat({ baseUrl, model, messages, temperature, onDelta }) {
    const url = chatUrl(baseUrl)
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            model,
            messages,
            temperature,
            stream: true,
        }),
    })

    if (!response.ok) {
        throw await parseErrorResponse(response, url)
    }

    if (!response.body) {
        throw new Error(`No streaming body from ${url}`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    let fullText = ""

    function consumeLine(line) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(":")) return false
        if (!trimmed.startsWith("data:")) return false

        const data = trimmed.slice("data:".length).trimStart()
        if (data === "[DONE]") return true

        let payload
        try {
            payload = JSON.parse(data)
        } catch {
            return false
        }

        const delta = payload?.choices?.[0]?.delta?.content ?? ""
        if (delta) {
            fullText += delta
            onDelta(delta)
        }

        return false
    }

    while (true) {
        const { value, done } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })

        while (true) {
            const newline = buffer.indexOf("\n")
            if (newline === -1) break

            const line = buffer.slice(0, newline)
            buffer = buffer.slice(newline + 1)

            if (consumeLine(line)) return fullText
        }
    }

    buffer += decoder.decode()
    if (buffer) consumeLine(buffer)

    return fullText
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

async function main() {
    const args = parseArgs(process.argv.slice(2))
    let messages = [{ role: "system", content: args.system }]

    console.log(`Chat endpoint: ${args.baseUrl}`)
    console.log("Type /exit or Ctrl-D to quit. Type /reset to clear history.\n")

    process.stdin.setEncoding("utf8")

    while (true) {
        const raw = await prompt("you> ")
        if (raw === "") break

        const user = raw.trim()
        if (!user) continue
        if (user === "/exit" || user === "/quit") break
        if (user === "/reset") {
            messages = [{ role: "system", content: args.system }]
            console.log("history reset\n")
            continue
        }

        messages.push({ role: "user", content: user })

        try {
            let assistant

            if (args.stream) {
                process.stdout.write("assistant> ")
                assistant = await streamChat({
                    baseUrl: args.baseUrl,
                    model: args.model,
                    messages,
                    temperature: args.temperature,
                    onDelta: (delta) => process.stdout.write(delta),
                })
                process.stdout.write("\n\n")
            } else {
                assistant = await postChat({
                    baseUrl: args.baseUrl,
                    model: args.model,
                    messages,
                    temperature: args.temperature,
                })
                console.log(`assistant> ${assistant}\n`)
            }

            messages.push({ role: "assistant", content: assistant })
        } catch (error) {
            console.error(`\n${error.message}\n`)
        }
    }
}

main().catch((error) => {
    console.error(error.message)
    process.exit(1)
})
