import React from "react";
import "./App.css";
import { BrowserRouter as Router, Switch, Route, Link } from "react-router-dom";

import RecPage from "./RecPage";
import Login from "./Login";

function App() {
  return (
    <Router>
      <div className="App">
        <h1>~|(Recordmendations)|~</h1>

        <Switch>
          <Route path="/brittany">
            <RecPage name="Brittany" />
          </Route>
          <Route path="/frankie">
            <RecPage name="Frankie" />
          </Route>
          <Route path="/">
            <Login />
          </Route>
        </Switch>
      </div>
    </Router>
  );
}

export default App;
