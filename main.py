from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from openai import OpenAI
import requests
from bs4 import BeautifulSoup
from pypdf import PdfReader
import numpy as np
import faiss
from sentence_transformers import SentenceTransformer

app = FastAPI()

# -------- CORS --------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -------- GROQ CLIENT --------
client = OpenAI(
    api_key="add api",
    base_url="https://api.groq.com/openai/v1"
)

# -------- EMBEDDING MODEL --------
embed_model = SentenceTransformer("all-MiniLM-L6-v2")

# -------- GLOBAL STORAGE --------
documents = []
metadata = []
embeddings = []
index = None

# -------- REQUEST MODEL --------
class QueryRequest(BaseModel):
    question: str


# ================================
# -------- UTIL FUNCTIONS --------
# ================================

def extract_pdf(file):
    reader = PdfReader(file)
    text = ""
    for page in reader.pages:
        t = page.extract_text()
        if t:
            text += t + "\n"
    return text


def extract_url(url):
    res = requests.get(url, timeout=10)
    soup = BeautifulSoup(res.text, "html.parser")
    return " ".join([p.text for p in soup.find_all("p")])


def chunk_text(text, size=200):
    words = text.split()
    return [" ".join(words[i:i+size]) for i in range(0, len(words), size)]


def get_embedding(text):
    return np.array(embed_model.encode(text), dtype="float32")


def build_index():
    global index

    if len(embeddings) == 0:
        return

    dim = len(embeddings[0])
    index = faiss.IndexFlatL2(dim)
    index.add(np.array(embeddings))

    print(f"✅ Index built with {len(embeddings)} chunks")


def retrieve(query, k=4):
    if index is None or len(embeddings) == 0:
        return []

    query_vec = get_embedding(query)
    D, I = index.search(np.array([query_vec]), k)

    results = []
    for i in I[0]:
        if i < len(documents):
            results.append({
                "text": documents[i],
                "source": metadata[i]
            })

    return results


# ================================
# -------- API ENDPOINTS ---------
# ================================

@app.post("/reset")
def reset():
    global documents, metadata, embeddings, index

    documents.clear()
    metadata.clear()
    embeddings.clear()
    index = None

    return {"message": "Knowledge base reset successful ✅"}


@app.post("/upload-pdf")
async def upload_pdf(file: UploadFile = File(...)):
    global documents, embeddings, metadata

    text = extract_pdf(file.file)
    chunks = chunk_text(text)

    count = 0
    for chunk in chunks:
        if len(chunk) > 50:
            documents.append(chunk)
            embeddings.append(get_embedding(chunk))
            metadata.append("PDF")
            count += 1

    build_index()

    return {
        "message": "PDF processed ✅",
        "chunks_added": count,
        "total_chunks": len(documents)
    }


@app.post("/upload-url")
def upload_url(url: str):
    global documents, embeddings, metadata

    text = extract_url(url)
    chunks = chunk_text(text)

    count = 0
    for chunk in chunks:
        if len(chunk) > 50:
            documents.append(chunk)
            embeddings.append(get_embedding(chunk))
            metadata.append(url)
            count += 1

    build_index()

    return {
        "message": "URL processed ✅",
        "chunks_added": count,
        "total_chunks": len(documents)
    }


@app.post("/ask")
def ask(data: QueryRequest):

    if index is None or len(embeddings) == 0:
        return {"answer": "❌ No data uploaded", "sources": []}

    contexts = retrieve(data.question)

    if not contexts:
        return {"answer": "❌ No relevant context found", "sources": []}

    context_text = "\n".join([c["text"] for c in contexts])

    # ✅ FIXED INDENTATION HERE
    prompt = f"""
You are a professional AI assistant.

STRICT OUTPUT FORMAT RULES:
- Always write in clean Markdown style
- Use proper bullet points with spacing
- Each point should be on a new line
- Do NOT use asterisks like * this format
- Use "-" for bullets only
- Add headings when needed
- Keep output structured and readable
- Avoid dumping raw text

FORMAT EXAMPLE:

Technologies:
- Machine Learning
- Deep Learning
- Generative AI

Context:
{context_text}

Question:
{data.question}
"""

    try:
        res = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3
        )

        answer = res.choices[0].message.content

    except Exception as e:
        print("❌ LLM ERROR:", e)
        return {
            "answer": f"⚠️ LLM Error: {str(e)}",
            "sources": []
        }

    return {
        "answer": answer,
        "sources": list(set([c["source"] for c in contexts]))
    }