import { verifyKey } from "discord-interactions";

export default {
    async fetch(request, env) {

        // Getting Airtable connection
        if (request.method === "GET")
        {
            //check if token and id for airtable is missing
            if (!env.AIRTABLE_TOKEN || !env.AIRTABLE_BASE_ID)
            {
                return Response.json
                (
                    {error: "Airtable config is missing"},
                    {status: 500}
                );
            }

            const airtableUrl = new URL(`https://api.airtable.com/v0/${env.AIRTABLE_BASE_ID}/Events`);

            airtableUrl.searchParams.set("maxRecords", "5");

            //fetch airtable data
            const response = await fetch(airtableUrl,
            {
                headers:
                {
                    Authorization: `Bearer ${env.AIRTABLE_TOKEN}`,
                },
            });

            if (!response.ok)
            {
                return Response.json
                (
                    {error: "Could not read the Airtable Events table"},
                    {status: 502}
                );
            }

            const data = await response.json();

            return Response.json
            ({
                message: "Airtable connection successful!",
                recordsFound: data.records.length,
            });
        }

        // Receive Discord inputs.
        if (request.method === "POST")
        {

            if (!env.DISCORD_PUBLIC_KEY)
            {
                return Response.json(
                    { error: "Discord public key is missing" },
                    { status: 500 }
                );
            }

            // wait for text 
            const body = await request.text();
            const signature = request.headers.get("X-Signature-Ed25519");
            const timestamp = request.headers.get("X-Signature-Timestamp");

            // Verify that Discord sent this request.
            let isValid = false;
            if (signature && timestamp)
            {
                try
                {
                    isValid = await verifyKey
                    (
                        body,
                        signature,
                        timestamp,
                        env.DISCORD_PUBLIC_KEY
                    );
                }
                catch
                {
                    isValid = false;
                }
            }

            if (!isValid)
            {
                return Response.json
                (
                    {error: "Invalid Discord request"},
                    {status: 401}
                );
            }

            // Turns request text to JavaScript data.
            const interaction = JSON.parse(body);

            // PONG response from discord 
            if (interaction.type === 1)
            {
                return Response.json
                ({
                    type: 1
                });
            }

            if (interaction.type === 2)
            {
                const commandName = interaction.data.name;
                console.log("Received command:", commandName);   

                if (commandName === "hello")
                {
                    return Response.json({
                        type: 4, data: {content: "Hello!"}
                    });
                }
                // check for usable commands
                if (commandName === "help")
                {
                    return Response.json
                    ({
                        type: 4, data:
                        {
                            content:
                                "**Guild Event Manager**\n" +
                                "/hello - check the bot is working\n" +
                                "/create title - create a new event\n" +
                                "/events - list all events\n" +
                                "/help - show this list",
                            flags: 64
                        }
                    });
                }
                if (commandName === "create")
                {

                    // false check when used in dm
                    if (!interaction.guild_id)
                    {
                        return Response.json({
                            type: 4,
                            data: {content: "Use this command inside a server."}
                        });
                    }

                    const title = interaction.data.options[0].value;
                    const guildId = interaction.guild_id;
                    const userId = interaction.member.user.id;

                    // Create a new event in Airtable
                    try
                    {
                        const response = await fetch(
                            `https://api.airtable.com/v0/${env.AIRTABLE_BASE_ID}/Events`,
                            {
                                method: "POST",
                                headers:
                                {
                                    Authorization: `Bearer ${env.AIRTABLE_TOKEN}`,
                                    "Content-Type": "application/json"
                                },
                                body: JSON.stringify
                                ({
                                    fields:
                                    {
                                        EventName: title,
                                        DiscordServerId: guildId,
                                        CreatedBy: userId
                                    }
                                })
                            }
                        );

                        if (!response.ok)
                        {
                            console.error("Airtable create failed:", response.status);
                            return Response.json({
                                type: 4,
                                data: {content: "Sorry, the event could not be saved."}
                            });
                        }

                        const record = await response.json();

                        return Response.json
                        ({
                            type: 4,
                            data: {content: `Event #${record.fields.EventNumber} created: ${title}`}
                        });

                    } catch (error)
                    {
                        console.error("Create event error:", error.message);
                        return Response.json
                        ({
                            type: 4,
                            data: {content: "Create event went wrong. Please try again."}
                        });
                    }
                }
                if (commandName === "events")
                {
                    // false check when used in dm
                    if (!interaction.guild_id)
                    {
                        return Response.json
                        ({
                            type: 4,
                            data: { content: "Use this command inside a server." }
                        });
                    }

                    const guildId = interaction.guild_id;

                    const listUrl = new URL(`https://api.airtable.com/v0/${env.AIRTABLE_BASE_ID}/Events`);
                    listUrl.searchParams.set("filterByFormula", `{DiscordServerId}='${guildId}'`);
                    listUrl.searchParams.set("sort[0][field]", "EventNumber");
                    listUrl.searchParams.set("sort[0][direction]", "asc");
                    listUrl.searchParams.set("maxRecords", "10");

                    try {
                        const response = await fetch(listUrl,
                            {
                                headers:
                                {
                                    Authorization: `Bearer ${env.AIRTABLE_TOKEN}`
                                }
                            });

                        const data = await response.json();

                        const lines = data.records.map(record => `#${record.fields.EventNumber} ${record.fields.EventName}`);

                        return Response.json
                            ({
                                type: 4,
                                data:
                                {
                                    content: "**Events in this server**\n" + lines.join("\n")
                                }
                            });
                    }
                    catch (error)
                    {
                        return Response.json
                            ({
                                type: 4,
                                data: { content: "Event fetch went wrong. Please try again." }
                            });
                    }


                }
            }

            return Response.json
            ({
                error: "Interaction not supported yet"
            }, { status: 400 });

        }

        return Response.json
        (
            {error: "Method not allowed"},
            {status: 405}
        );
    },
};
