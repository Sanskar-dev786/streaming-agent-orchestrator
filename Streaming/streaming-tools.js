
import { GoogleGenAI } from "@google/genai";

const client = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

const MODEL = "gemini-3.5-flash-lite";

// ==========================================
// 1. MATH SPECIALIST AGENT TOOLS
// ==========================================

function multiplyNumbers(num1, num2) {
    return num1 * num2;
}

const MultiplyTool = {
    type: "function",
    name: "multiply_numbers",
    description: "Multiply two numbers and return the result.",
    parameters: {
        type: "object",
        properties: {
            num1: {
                type: "number",
                description: "First number"
            },
            num2: {
                type: "number",
                description: "Second number"
            }
        },
        required: ["num1", "num2"]
    }
};

// ==========================================
// 2. MATH SPECIALIST AGENT
// ==========================================

async function mathAgent(task) {

    console.log("\n[Math Agent] Task received:", task);

    const interaction = await client.interactions.create({
        model: MODEL,

        input: `
            You are a Math Specialist Agent.
            Solve the user's mathematical task using your available tools.
            For multiplication, use the multiply_numbers tool.

            User task: ${task}
        `,

        tools: [MultiplyTool]
    });

    const functionCalls = [];

    // Detect function calls
    for (const step of interaction.steps ?? []) {

        if (step.type === "function_call") {

            functionCalls.push(step);
        }
    }

    // If no tool was called, return the model's response
    if (functionCalls.length === 0) {
        return interaction.output_text ?? "Math Agent could not solve the task.";
    }

    // Execute specialist tools
    const functionResults = [];

    for (const call of functionCalls) {

        let result;

        if (call.name === "multiply_numbers") {

            const { num1, num2 } = call.arguments;

            result = multiplyNumbers(num1, num2);
        }

        functionResults.push({
            type: "function_result",
            name: call.name,
            call_id: call.id,
            result: {
                answer: result
            }
        });
    }

    // Send tool results back to Math Agent
    const finalInteraction = await client.interactions.create({
        model: MODEL,
        previous_interaction_id: interaction.id,
        input: functionResults
    });

    console.log("[Math Agent] Result:", finalInteraction.output_text);

    return finalInteraction.output_text;
}

// ==========================================
// 3. MAIN AGENT TOOL DECLARATION
// ==========================================

const call_math_agent = {
    type: "function",
    name: "call_math_agent",
    description: "Delegate mathematical tasks and calculations to the Math Specialist Agent.",
    parameters: {
        type: "object",
        properties: {
            task: {
                type: "string",
                description: "The mathematical task to delegate to the Math Specialist Agent."
            }
        },
        required: ["task"]
    }
};

// ==========================================
// 4. MAIN COORDINATOR AGENT
// ==========================================

async function mainAgent(userQuestion) {

    console.log("\n[Main Agent] Processing user question...\n");

    const stream = await client.interactions.create({
        model: MODEL,

        input: `
            You are a Main Coordinator Agent.

            Understand the user's question.
            For mathematical tasks, delegate the work
            to the Math Specialist Agent using call_math_agent.

            Pass the mathematical task as a natural-language instruction.
            Do not generate shell commands.

            User Question: ${userQuestion}
        `,

        tools: [call_math_agent],
        stream: true
    });

    const functionCalls = [];

    let interactionId = null;

    // --------------------------------------
    // 4A. Capture Main Agent streaming events
    // --------------------------------------

    for await (const event of stream) {

        // Capture interaction ID
        if (event.event_type === "interaction.created") {

            interactionId = event.interaction.id;
        }

        // Detect function call
        else if (event.event_type === "step.start") {

            const step = event.step;

            if (step.type === "function_call") {

                console.log("[Main Agent] Function:", step.name);

                functionCalls.push({
                    id: step.id,
                    name: step.name,
                    index: event.index,
                    arguments: ""
                });
            }
        }

        // Capture streamed arguments and text
        else if (event.event_type === "step.delta") {

            if (event.delta.type === "text") {

                process.stdout.write(event.delta.text);
            }

            if (event.delta.type === "arguments_delta") {

                const call = functionCalls.find(
                    call => call.index === event.index
                );

                if (call) {
                    call.arguments += event.delta.arguments;
                }
            }
        }

        // Interaction completed
        else if (event.event_type === "interaction.completed") {

            console.log(
                "\n\n[Main Agent] Status:",
                event.interaction.status
            );
        }
    }

    // --------------------------------------
    // 4B. Parse function-call arguments
    // --------------------------------------

    for (const call of functionCalls) {

        call.arguments = JSON.parse(call.arguments);
    }

    console.log("\n[Main Agent] Captured calls:", functionCalls);

    // No function calls: nothing to delegate
    if (functionCalls.length === 0) {
        return;
    }

    if (!interactionId) {
        throw new Error("Could not capture Main Agent interaction ID.");
    }

    // --------------------------------------
    // 4C. Execute specialist agents
    // --------------------------------------

    const functionResults = [];

    for (const call of functionCalls) {

        let result;

        if (call.name === "call_math_agent") {

            result = await mathAgent(call.arguments.task);
        } else {
            throw new Error(`Unknown function: ${call.name}`);
        }

        console.log("\n[Main Agent] Specialist result:", result);

        functionResults.push({
            type: "function_result",
            name: call.name,
            call_id: call.id,
            result: {
                specialist_result: result
            }
        });
    }

    // --------------------------------------
    // 4D. Send specialist results to Gemini
    // --------------------------------------

    console.log("\n[Main Agent] Sending results back to Gemini...\n");

    const finalStream = await client.interactions.create({
        model: MODEL,

        previous_interaction_id: interactionId,

        input: functionResults,

        stream: true
    });

    // --------------------------------------
    // 4E. Stream Main Agent final response
    // --------------------------------------

    let finalResponse = "";

    for await (const event of finalStream) {

        if (event.event_type === "step.delta") {

            if (event.delta.type === "text") {

                finalResponse += event.delta.text;

                process.stdout.write(event.delta.text);
            }
        }
    }

    console.log("\n");

    return finalResponse;
}

// ==========================================
// 5. RUN MAIN AGENT
// ==========================================

const userQuestion = "Calculate 25 multiplied by 4 using the math agent.";

const result = await mainAgent(userQuestion);

console.log("\nFinal Main Agent Response:", result);
