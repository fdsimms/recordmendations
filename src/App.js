import React from "react";
import "./App.css";

import Page from "./Page";

function App() {
  return (
    <div className="App">
      <h1>Recordmendations</h1>
      <h2>Log in:</h2>
      <a href="/frankie">Frankie</a>
      <br></br>
      <a href="/brittany">Brittany</a>

      <Page name="Frankie" />
    </div>
  );
}

export default App;
