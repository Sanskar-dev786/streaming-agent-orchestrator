import { GoogleGenAI } from "@google/genai";

const client = new GoogleGenAI({apiKey:process.env.GEMINI_API_KEY});

const stream = await client.interactions.create({
    model:"gemini-3.5-flash-lite",
    input:"What is Google",
    stream:true
});


for await (const event of stream) {
    console.log(event)
    if(event.event_type === "interaction.created"){
        console.log("Interaction started")
    }
    else if (event.event_type == "step.delta"){
        if (event.delta.type === "text") {
            process.stdout.write(event.delta.text);
        }
    }
    else if (event.event_type == "interaction.completed"){
        console.log("Interaction completed.")
    }
}

