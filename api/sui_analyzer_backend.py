
import os
import json
import logging
import subprocess
from typing import List, Optional, Any, Dict

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
import google.generativeai as genai
from dotenv import load_dotenv

# --- Basic Setup ---
load_dotenv()
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(name)s - %(message)s')
logger = logging.getLogger(__name__)

# --- Environment & API Key ---
GOOGLE_API_KEY = os.environ.get('GOOGLE_API_KEY')
if not GOOGLE_API_KEY:
    logger.warning("GOOGLE_API_KEY environment variable not set. The API will not work.")
else:
    genai.configure(api_key=GOOGLE_API_KEY)

# --- Configuration (Simplified from deepwiki-open) ---
configs = {
    "lang_config": {
        "supported_languages": {
            "en": "English", "zh": "Mandarin Chinese (中文)",
        },
        "default": "en"
    },
    "providers": {
        "google": {
            "default_model": "gemini-2.5-flash",
            "models": {
                "gemini-2.5-flash": {
                    "temperature": 0.8,
                    "top_p": 0.9,
                }
            }
        }
    }
}

def get_model_config(model=None):
    provider_config = configs["providers"]["google"]
    if not model:
        model = provider_config.get("default_model")
    model_params = provider_config.get("models", {}).get(model, {})
    return {"model_kwargs": {"model": model, **model_params}}

# --- FastAPI App ---
app = FastAPI(
    title="Sui Contract Analyzer API",
    description="A simple API to analyze Sui contracts and answer questions."
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Pydantic Models ---
class SuiAnalyzeRequest(BaseModel):
    address: str
    network: str

class ChatMessage(BaseModel):
    role: str
    content: str

class ChatCompletionRequest(BaseModel):
    address: str = Field(..., description="The address of the smart contract to query")
    network: str = Field("mainnet", description="The network the contract is on (e.g., 'mainnet')")
    messages: List[ChatMessage] = Field(..., description="List of chat messages")
    model: Optional[str] = Field(None, description="Model name for the specified provider")
    language: Optional[str] = Field("en", description="Language for content generation")

# --- API Endpoints ---

@app.post("/api/sui/analyze")
async def analyze_sui_contract(request: SuiAnalyzeRequest):
    address = request.address
    network = request.network
    # Using a temporary file in the current directory for simplicity
    output_file = f"./{network}_{address}_contract.json"

    rpc_urls = {
        "mainnet": "https://fullnode.mainnet.sui.io:443",
        "testnet": "https://fullnode.testnet.sui.io:443",
        "devnet": "https://fullnode.devnet.sui.io:443",
    }
    rpc_url = rpc_urls.get(network.lower())

    if not rpc_url:
        raise HTTPException(status_code=400, detail=f"Invalid network: '{network}'")

    logger.info(f"Analyzing Sui contract {address} on {network}")
    try:
        # Switch environment first
        logger.info(f"Switching Sui environment to {network}")
        switch_command = ["sui", "client", "switch", "--env", network]
        switch_result = subprocess.run(
            switch_command, capture_output=True, text=True, timeout=15
        )
        if switch_result.returncode != 0:
            error_detail = f"Failed to switch Sui environment to '{network}': {switch_result.stderr}"
            logger.error(error_detail)
            # We can treat this as a warning and continue, as RPC URL is set next
            logger.warning("Continuing despite environment switch failure, as RPC URL will be set.")

        # Fetch the object data
        env = os.environ.copy()
        env["SUI_RPC_URL"] = rpc_url
        command = ["sui", "client", "object", address, "--json"]
        
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=30, env=env
        )
        
        # Add robust JSON parsing and error logging
        try:
            if not result.stdout.strip():
                raise ValueError("The 'sui client object' command returned empty output.")
            object_data = json.loads(result.stdout)
        except (json.JSONDecodeError, ValueError) as e:
            logger.error(f"Failed to parse JSON from 'sui client object' command. Error: {e}")
            logger.error(f"Stdout: {result.stdout}")
            logger.error(f"Stderr: {result.stderr}")
            raise HTTPException(status_code=500, detail="Failed to get valid data from the Sui network. The command output was not valid JSON.")

        contract_code = json.dumps(object_data, indent=2)


        with open(output_file, "w", encoding="utf-8") as f:
            f.write(contract_code)

        logger.info(f"Successfully saved Sui contract info to {output_file}")
        return {
            "message": "Sui contract info fetched and saved successfully.",
            "file_path": output_file
        }
    except FileNotFoundError:
        logger.error("The 'sui' command was not found.")
        raise HTTPException(status_code=500, detail="The 'sui' command is not available.")
    except subprocess.CalledProcessError as e:
        error_detail = f"The 'sui client object' command failed: {e.stderr}"
        logger.error(error_detail)
        raise HTTPException(status_code=500, detail=error_detail)
    except Exception as e:
        logger.error(f"An unexpected error occurred: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/sui/check_analysis")
async def check_sui_analysis(request: SuiAnalyzeRequest):
    """
    Checks if a Sui contract has already been analyzed and the file exists.
    """
    output_file = f"./{request.network}_{request.address}_contract.json"
    if os.path.exists(output_file):
        logger.info(f"Found existing analysis file for {request.address} on {request.network}: {output_file}")
        return {"exists": True}
    else:
        logger.info(f"No existing analysis file for {request.address} on {request.network}.")
        return {"exists": False}


@app.post("/chat/completions/stream")
async def chat_completions_stream(request: ChatCompletionRequest):
    if not request.messages:
        raise HTTPException(status_code=400, detail="No messages provided")

    query = request.messages[-1].content
    language_code = request.language or "en"
    language_name = configs["lang_config"]["supported_languages"].get(language_code, "English")
    
    conversation_history = ""
    for message in request.messages[:-1]:
        conversation_history += f"{message.role}: {message.content}\n"

    system_prompt = f"""你是一个专业的 Sui 链上合约分析助手。
    你的任务是根据提供的合约源码和上下文，用中文（{language_name}）回答用户的问题。
    你必须严格遵守以下规则：
    1. 回答必须以【一句话总结】开头，用最精炼的语言概括核心结论。
    2. 主体内容必须使用项目符号（-）列出 3-5 个关键点，每个点不超过 1-2 行。
    3. 如果涉及安全风险、权限控制、中心化问题等，请在相关条目前加上⚠️图标，并单独列出。
    4. **禁止输出多个连续的空行或大段落。所有信息必须紧密衔接，只允许在项目符号之间有换行。**
    5. 保持语气专业、简洁、易懂，避免学术化表达。

    示例格式：
    【一句话总结】这是一个去中心化交易所的核心合约包，主要负责订单簿和资产结算。
    - 订单簿管理：支持创建、取消和修改买卖单。
    - 用户资产：通过 BalanceManager 跟踪用户的开放订单和交易量。
    - ⚠️ 高度中心化：大部分关键操作需要 AdminCap 权限。

    现在，请根据以下上下文和用户问题进行回答：
    """

    # For Sui, we read the file saved by the analyze endpoint
    contract_file_path = f"./{request.network}_{request.address}_contract.json"
    context_text = ""
    try:
        with open(contract_file_path, "r", encoding="utf-8") as f:
            contract_code = f.read()
        if not contract_code.strip():
            raise FileNotFoundError("Contract file is empty.")
        context_text = f"## Contract: {request.address}\n\n{contract_code}"
    except FileNotFoundError:
        logger.error(f"Contract file not found at {contract_file_path}.")
        async def error_stream():
            yield "Error: Contract has not been analyzed. Please click 'Analyze' first."
        return StreamingResponse(error_stream(), media_type="text/event-stream")

    prompt = f"{system_prompt}\n\n"
    if conversation_history:
        prompt += f"## Conversation History:\n{conversation_history}\n"
    
    prompt += f"## Contract Source/Info:\n{context_text}\n\n"
    prompt += f"## User Query:\n{query}\n\n## Answer:\n"

    model_config = get_model_config(model=request.model)["model_kwargs"]

    async def response_stream():
        try:
            generation_params = model_config.copy()
            model_name = generation_params.pop("model")
            model = genai.GenerativeModel(model_name=model_name, generation_config=generation_params)
            logger.info(f"Sending prompt to LLM...")
            response = model.generate_content(prompt, stream=True)
            for chunk in response:
                if hasattr(chunk, 'text'):
                    yield chunk.text
        except Exception as e:
            logger.error(f"Error in streaming response: {str(e)}", exc_info=True)
            yield f"\nError: {str(e)}"

    return StreamingResponse(response_stream(), media_type="text/event-stream")

@app.get("/")
async def root():
    return {"message": "Sui Contract Analyzer API is running."}

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8002)) # Use a different port to avoid conflict
    logger.info(f"Starting Sui Analyzer API on port {port}")
    uvicorn.run(app, host="0.0.0.0", port=port)
