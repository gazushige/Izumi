import { useEffect, useState } from "react";

function App() {
  const [message, setMessage] = useState("Loading...");

  useEffect(() => {
  fetch("/api/health")
    .then((res) => res.json())
    .then((data) => {
      const result = data as { message: string };
      setMessage(result.message);
    })
    .catch(() => {
      setMessage("API connection failed");
    });
}, []);

  return (
    <main className="flex flex-col items-center justify-center min-h-screen bg-gray-100">
      <h1 className="text-4xl text-blue-500 font-bold">React + Hono</h1>
      <hr className="my-4 w-1/2 border-gray-300" />
      <p className="text-lg">{message}</p>
    </main>
  );
}

export default App;