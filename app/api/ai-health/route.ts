import { generateText } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function GET() {
  try {
    const result = await generateText({
      model: openai('gpt-5-mini'),
      prompt: 'ping',
    });
    return new Response(
      JSON.stringify({ ok: true, text: result.text }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(
      JSON.stringify({ ok: false, error: message }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  }
}


