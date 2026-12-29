import { GoogleGenAI } from "@google/genai";

const client = new GoogleGenAI({
    apiKey:process.env.GEMINI_API_KEY
});

const Model = "gemini-3.5-flash-lite"

function Calculate_area(length, breadth){
    return length * breadth
}

function weather_function(city){
    return {
        location:city,
        temperature:12
    }
}

const allowedCommands = ["pwd", "ls", "date", "whoami"];

function isCommandAllowed(task){
    const command = task[0]
    return allowedCommands.includes(command)

}

async function execute_bash (task){
    if(!isCommandAllowed(task)){
        return {
            output:"",
            error:"Command is not permited",
            exitCode: 0

        }
    }
    const proc = Bun.spawn((task) ,{
        stdout:"pipe",
        stderr:"pipe"
    })

    const outputPromse = new Response(proc.stdout).text()
    const errorPromse = new Response(proc.stderr).text()

    const exitCode = await proc.exited

    const output = await outputPromse
    const error = await errorPromse

    return {
        output,
        error,
        exitCode
    }

}

const areaTool = {
    type:"function",
    name:"Calculate_area",
    description:"Calculate the area and return the result",
    parameters:{
        type:"object",
        properties:{
            length:{
                type:"number",
                description:"First Number"
            },
            breadth:{
                type:"number",
                description:"Second Number"
            }
        },
        required:["length", "breadth"]
    },
    
}

const weatherTool = {
    type:"function",
    name:"weather_function",
    description:"Find the weather of a given city and return to the main agent",
    parameters:{
        type:"object",
        properties:{
            city:{
                type:"string",
                description:"Name of the  city"
            }
        },
        required:["city"]
    }
    
}

const BashTool = {
    type:"function",
    name:"execute_bash",
    description:"Execute an allowed Bash command and return its output, error, and exit code.",
    parameters:{
        type:"object",
        properties:{
            task:{
                type:"array",
                items:{
                    type:"string"
                },
                description:"Command and its arguments, for example ['pwd'] or ['ls']."
            }
        },
        required:["task"]
    }
    
}

async function weatherAgent(task) {
    const interaction = await client.interactions.create({
        model:Model,
        input:`
        You are a Weather Specialist Agent.
        Solve the user's weather-related task using your available tools.

        Use the weather_function tool to retrieve weather information.
        Provide the temperature, weather condition, humidity, and wind speed
        whenever these details are available.

        Do not invent weather information.
        If the requested information is unavailable, clearly mention it.

        User task: ${task}
    `,
        tools:[weatherTool],
    })


    const functionCalls = [];
    for (const step of interaction.steps) {

        if (step.type ==="function_call"){
            functionCalls.push(step)
        }
    }

    if(functionCalls.length === 0){
        return  interaction.output_text ?? "Weather Agent could not find the weatehr of the given city.";
    }

    const functionResult = [];
    for(const call of functionCalls){

        let result
        if (call.name ==="weather_function"){
            const {city} = call.arguments;
            result = weather_function(city)
        }

        functionResult.push({
            type:"function_result",
            name:call.name,
            call_id:call.id,
            result:{
                answer:result
            }
        })
    }

    const finalInteraction = await client.interactions.create({
        model:Model,
        input:functionResult,
        previous_interaction_id:interaction.id
    })

    return finalInteraction.output_text

    
}


async function mathAgent(task) {
    const interaction = await client.interactions.create({
        model: Model,
        input:`
            You are a Math Specialist Agent.
            Solve the user's mathematical task using your available tools.
            For calculate Area, use the Calculate_area tool.

            User task: ${task}
        `,
        tools:[areaTool]
    })
    const functionCalls = [];
    for (const step of interaction.steps) {

        if (step.type ==="function_call"){
            functionCalls.push(step)
        }

    }
    if(functionCalls.length === 0){
        return  interaction.output_text ?? "Math Agent could not solve the task.";
    }

    const functionResult = [];
    for(const call of functionCalls){

        let result;

        if(call.name === "Calculate_area"){
            const {length, breadth} = call.arguments
            result = Calculate_area(length, breadth)

        }
        functionResult.push({
            type:"function_result",
            name:call.name,
            call_id:call.id,
            result:{
                answer:result
            }
        })

    }

    // Send output result back to the mathAgent
    const finalInteraction = await client.interactions.create({
        model:Model,
        input:functionResult,
        previous_interaction_id:interaction.id
    })

    return finalInteraction.output_text
    
}

async function bashAgent(task) {
    const interaction = await client.interactions.create({
        model:Model,
        input: `
        You are a Bash Specialist Agent.
        Handle the user's command-line tasks using your available tools.

        Use the execute_bash tool to execute permitted Bash commands.
        Only execute commands supported by the tool.

        Explain the command output clearly.
        If a command fails, explain the error.
        Never claim a command was executed unless the tool returned its result.

        User task: ${task}
    `,
        tools:[BashTool]

    })

    const functionCalls = [];
    for(const step of interaction.steps){

        if(step.type === "function_call"){
            functionCalls.push(step)
        }
    }
    if(functionCalls.length === 0){
        return  interaction.output_text ?? "Math Agent could not solve the task.";
    }


    const functionResult = [];
    for (const call of functionCalls){

        let result
        if(call.name =="execute_bash"){
            const {task} = call.arguments;
            result = await execute_bash(task)

        }
        functionResult.push({
            type:"function_result",
            name:call.name,
            call_id:call.id,
            result:{
                answer:result
            }
        })
    }

    const finalInteraction = await client.interactions.create({
        model:Model,
        input:functionResult,
        previous_interaction_id: interaction.id,

    })

    return finalInteraction.output_text;
    
}
const call_math_agent = {
    type:"function",
    name:"call_math_agent",
    description: "Delegate mathematical tasks, calculations, and problem-solving requests to the Math Specialist Agent.",
    parameters:{
        type:"object",
        properties:{
            task:{
                type:"string",
                description:"The mathematical task to delegate to the Math Specialist Agent."
            }
        },
        required:["task"]
    }
}

const call_weather_agent = {
    type:"function",
    name:"call_weather_agent",
    description: "Delegate weather-related tasks, including current weather with the help of weather tools to display weather forecasts, to the Weather Specialist Agent.",
    parameters:{
        type:"object",
        properties:{
            task:{
                type:"string",
                description:"The weather task to delegate to the Weather Spacialist Agent."
            }
        },
        required:["task"]
    }
}

const call_bash_agent = {
    type:"function",
    name:"call_bash_agent",
    description: "Delegate command-line tasks, such as checking directories, listing files, and executing permitted shell commands, to the Bash Specialist Agent.",
    parameters:{
        type:"object",
        properties:{
            task:{
                type:"string",
                description:"The bash task to delegate to the Bash Spaialist Agent."
            }
        },
        required:["task"]
    }
}
async function mainAgent(task){

const stream = await client.interactions.create({
    model: "gemini-3.5-flash-lite",

    input: `
        You are a Main Coordinator Agent.

        Your responsibility is to understand the user's request
        and delegate tasks to the appropriate Specialist Agent.

        You have three available specialist agents:

        1. Math Agent:
           Delegate mathematical calculations and problem-solving tasks
           using call_math_agent.

        2. Weather Agent:
           Delegate weather-related questions, current conditions,
           and weather forecasts using call_weather_agent.

        3. Bash Agent:
           Delegate command-line tasks and permitted shell operations
           using call_bash_agent.

        Instructions:
        - Understand the user's request before delegating.
        - Select the appropriate specialist agent.
        - Pass the task as a clear natural-language instruction.
        - Do not invent results or pretend a specialist has executed a task.
        - Use multiple specialist agents when the request genuinely requires them.
        - Combine specialist results into a clear final response.

        User Request: ${task}
    `,

    tools: [
        call_math_agent,
        call_bash_agent,
        call_weather_agent
    ],

    stream: true
});

    const functionCalls = []
    let interactionId = null;
    for await (const event of stream) {
        if(event.event_type == "interaction.created"){
            interactionId = event.interaction.id

        } 
        else if (event.event_type ==="step.start"){
            const step = event.step;

            if(step.type === "function_call"){
                functionCalls.push({
                    id:step.id,
                    name:step.name,
                    index:event.index,
                    arguments:""
                })

            }
        }

        else if (event.event_type === "step.delta") {
            if (event.delta.type === "text") {
                process.stdout.write(event.delta.text);
            }

            if(event.delta.type ==="arguments_delta"){
                const call = functionCalls.find(
                    call=> call.index === event.index
                );

                if(call){
                    call.arguments += event.delta.arguments
                }

            }
        }
        else if (event.event_type === "interaction.completed"){

            console.log(
                "\n\n[Main Agent] Status:",
                event.interaction.status
            );
        }

    }
    for (const call of functionCalls) {

        call.arguments = JSON.parse(call.arguments);
    }

    console.log("\n[Main Agent] Captured calls:", functionCalls);

    if(functionCalls.length === 0){
        return;
    }

    if(!interactionId){
        throw new Error("Could not capture Main Agent interaction ID.");
    }

    const functionResult = []


    for(const call of functionCalls){
        let result;
        if(call.name ==="call_math_agent"){
            result = await mathAgent(call.arguments.task)
        }
        else if(call.name ==="call_bash_agent"){
            result = await bashAgent(call.arguments.task)
        }
       else if(call.name ==="call_weather_agent"){
            result = await  weatherAgent(call.arguments.task)
        } 
        else {
            throw new Error(`Unknown function: ${call.name}`);
        }

        console.log("\n[Main Agent] Specialist result:", result);

        functionResult.push({
            type:"function_result",
            name:call.name,
            call_id:call.id,
            result:{
                spacilist_result : result
            }

        })
    }

    console.log("\n[Main Agent] Sending results back to Gemini...\n");

    const finalStream = await client.interactions.create({
        model:Model,
        input:functionResult,
        previous_interaction_id:interactionId,
        stream:true
    })

    let finalResponse = "";

    for await (const event of finalStream){
        if(event.event_type ==="step.delta"){

            if(event.delta.type ==="text"){
                finalResponse += event.delta.text;

                process.stdout.write(event.delta.text)
            }

        }

    }

    console.log("\n");

    return finalResponse;


}
const task = "Check the weather of Sagar Madhya Pradesh";

const result = await mainAgent(task);

console.log("\nFinal Main Agent Response:", result);
