import React, { useState, useRef } from "react";
import axios from "axios";
import ReactMarkdown from "react-markdown";
import "./App.css";

const API = "http://localhost:8000";

function App() {
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const typingRef = useRef(null);
  const fileInputRef = useRef(null);

  // ---------------- TYPE EFFECT ----------------
  const typeText = (text, callback, done) => {
    let i = 0;
    let current = "";

    typingRef.current = setInterval(() => {
      current += text[i];
      i++;

      callback(current);

      if (i >= text.length) {
        clearInterval(typingRef.current);
        typingRef.current = null;
        if (done) done();
      }
    }, 15);
  };

  // ---------------- UPLOAD PDF ----------------
  const uploadPDF = async () => {
    if (!file) {
      alert("Please select a file");
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await axios.post(`${API}/upload-pdf`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      console.log("PDF Response:", res.data);

      alert("PDF uploaded successfully ✅");

      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      console.error(err);
      alert("PDF upload failed ❌");
    } finally {
      setUploading(false);
    }
  };

  // ---------------- UPLOAD URL ----------------
 const uploadURL = async () => {
  if (!url) {
    alert("Please enter URL");
    return;
  }

  try {
    const res = await axios.post(`${API}/upload-url?url=${url}`);

    alert(res.data?.message || "URL uploaded successfully ✅");

    // ❌ REMOVE THIS LINE (this is your issue)
    // setUrl("");

  } catch (err) {
    console.error(err);
    alert("URL upload failed ❌");
  }
};

  // ---------------- ASK QUESTION ----------------
  const askQuestion = async () => {
    if (!question) return alert("Enter question");

    const currentQuestion = question;
    setQuestion("");

    const botId = Date.now();

    setMessages((prev) => [
      ...prev,
      { id: botId, role: "user", content: currentQuestion },
      { id: botId + 1, role: "bot", content: "" },
    ]);

    setLoading(true);

    try {
      const res = await axios.post(`${API}/ask`, {
        question: currentQuestion,
      });

      const answerText = res.data.answer || "No answer found";

      typeText(
        answerText,
        (typed) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === botId + 1
                ? { ...msg, content: typed }
                : msg
            )
          );
        },
        () => setLoading(false)
      );
    } catch (err) {
      console.error(err);

      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          role: "bot",
          content: "❌ Error fetching response",
        },
      ]);

      setLoading(false);
    }
  };

  // ---------------- CLEAR CHAT ----------------
  const clearChat = () => {
    clearInterval(typingRef.current);
    typingRef.current = null;
    setMessages([]);
  };

  return (
    <div className="container">
      <h2>🤖 RAG Chatbot (Stable Version)</h2>

      {/* UPLOAD SECTION */}
      <div className="card">
        <h3>📄 Upload PDF</h3>

        <input
          type="file"
          ref={fileInputRef}
          onChange={(e) => setFile(e.target.files[0])}
        />

        <button onClick={uploadPDF} disabled={uploading}>
          {uploading ? "Uploading..." : "Upload PDF"}
        </button>

        <h3>🌐 Add URL</h3>

        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Enter URL"
        />

        <button onClick={uploadURL} disabled={uploading}>
          {uploading ? "Uploading..." : "Upload URL"}
        </button>
      </div>

      {/* CHAT BOX */}
      <div className="chat-box">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={msg.role === "user" ? "user-msg" : "bot-msg"}
          >
            <b>{msg.role === "user" ? "You" : "AI"}:</b>
            <ReactMarkdown>{msg.content}</ReactMarkdown>
          </div>
        ))}

        {loading && <div className="loader">🤖 Thinking...</div>}
      </div>

      {/* INPUT */}
      <div className="input-box">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything..."
          onKeyDown={(e) => e.key === "Enter" && askQuestion()}
        />

        <button onClick={askQuestion} disabled={loading}>
          Ask
        </button>

        <button className="clear-btn" onClick={clearChat}>
          Clear Chat
        </button>
      </div>
    </div>
  );
}

export default App;