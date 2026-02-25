import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { imageUrl, imageData } = await req.json()
    if (!imageUrl && !imageData) {
      return new Response(
        JSON.stringify({ error: 'Missing imageUrl or imageData' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Debug: Check API key
    const apiKey = Deno.env.get('OPENAI_API_KEY')
    console.log('API Key present:', !!apiKey)
    console.log('API Key prefix:', apiKey ? apiKey.substring(0, 7) + '...' : 'MISSING')
    console.log('API Key length:', apiKey ? apiKey.length : 0)

    if (!apiKey) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: 'OPENAI_API_KEY not found in environment',
          debug: 'Environment variables available: ' + Object.keys(Deno.env.toObject()).join(', ')
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Prepare image data for OpenAI
    let base64Image: string
    if (imageData) {
      base64Image = imageData
    } else {
      console.log('Fetching image from URL:', imageUrl)
      try {
        const response = await fetch(imageUrl)
        if (!response.ok) {
          throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`)
        }
        const arrayBuffer = await response.arrayBuffer()
        const uint8Array = new Uint8Array(arrayBuffer)
        base64Image = btoa(String.fromCharCode(...uint8Array))
        console.log('Image fetched successfully, size:', arrayBuffer.byteLength, 'bytes')
      } catch (fetchError) {
        console.error('Image fetch error:', fetchError)
        return new Response(
          JSON.stringify({
            success: false,
            error: `Failed to fetch image: ${fetchError.message}`
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Call OpenAI Vision API
    const openaiUrl = 'https://api.openai.com/v1/chat/completions'
    const requestBody = {
      model: "gpt-4o",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Analyze this commission screenshot and extract campaign names with their EUR amounts.

              Look for these exact campaign names: LuckyBet, GrandWin, Betano, Star Casino, Tokyo, Magic Planet, Allwyn, Synot Tip, GameWorldBet, EuroGold, Go4Games, MerkurXtip, RebuyStars

              Return ONLY valid JSON in this exact format:
              {"campaigns": [{"name": "CampaignName", "amount": 123.45}, {"name": "AnotherCampaign", "amount": 67.89}]}

              Extract the numerical amounts (in EUR) associated with each campaign found. Be precise with numbers.`
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/png;base64,${base64Image}`
              }
            }
          ]
        }
      ],
      max_tokens: 300,
      temperature: 0
    }

    console.log('Making OpenAI request to:', openaiUrl)
    console.log('Request model:', requestBody.model)

    const openaiResponse = await fetch(openaiUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody)
    })

    console.log('OpenAI Response status:', openaiResponse.status, openaiResponse.statusText)

    const responseText = await openaiResponse.text()
    console.log('OpenAI Response body:', responseText)
    if (!openaiResponse.ok) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `OpenAI API error: ${openaiResponse.status} ${openaiResponse.statusText}`,
          debug: {
            status: openaiResponse.status,
            statusText: openaiResponse.statusText,
            response: responseText,
            url: openaiUrl,
            hasApiKey: !!apiKey
          }
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    let openaiResult
    try {
      openaiResult = JSON.parse(responseText)
    } catch (parseError) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Failed to parse OpenAI response as JSON',
          debug: {
            parseError: parseError.message,
            responseText
          }
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const content = openaiResult.choices?.[0]?.message?.content || "{}"
    console.log('OpenAI content:', content)
    try {
      // Remove markdown code block formatting if present
      let cleanContent = content.trim()
      if (cleanContent.startsWith('```json')) {
        cleanContent = cleanContent.replace(/^```json\s*/, '').replace(/\s*```$/, '')
      } else if (cleanContent.startsWith('```')) {
        cleanContent = cleanContent.replace(/^```\s*/, '').replace(/\s*```$/, '')
      }

      const parsedResult = JSON.parse(cleanContent)
      return new Response(
        JSON.stringify({
          success: true,
          campaigns: parsedResult.campaigns || [],
          debug: {
            model: requestBody.model,
            tokensUsed: openaiResult.usage?.total_tokens || 0,
            rawContent: content,
            cleanedContent: cleanContent
          }
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    } catch (parseError) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Failed to parse OpenAI content response',
          debug: {
            parseError: parseError.message,
            content,
            cleanedAttempt: content.replace(/^```json\s*/, '').replace(/\s*```$/, '')
          }
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

  } catch (error) {
    console.error('Edge function error:', error)
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        debug: {
          stack: error.stack
        }
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})