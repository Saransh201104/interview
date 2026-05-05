import Link from "next/link";

export default function Home() {
  return (
    <div style={{ 
      fontFamily: "Arial", 
      textAlign: "center", 
      padding: "60px",
      backgroundColor: "#f4f6f8",
      minHeight: "100vh"
    }}>
      
      <h1 style={{fontSize:"40px", marginBottom:"10px"}}>
        AI Interview Assistant
      </h1>

      <p style={{fontSize:"18px", marginBottom:"40px"}}>
        Practice interviews with AI and get instant feedback.
      </p>

      <div style={{display:"flex", flexDirection:"column", gap:"20px", alignItems:"center"}}>

        <Link href="/upload_resume">
          <button style={buttonStyle}>
            Upload Resume
          </button>
        </Link>

        <Link href="/interview">
          <button style={buttonStyle}>
            Start Interview
          </button>
        </Link>

        <Link href="/report">
          <button style={buttonStyle}>
            View Report
          </button>
        </Link>

      </div>

    </div>
  );
}

const buttonStyle = {
  padding: "15px 30px",
  fontSize: "18px",
  borderRadius: "8px",
  border: "none",
  cursor: "pointer",
  backgroundColor: "#0070f3",
  color: "white",
  width: "220px"
};

