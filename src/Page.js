import React from "react";
import "./App.css";
var Airtable = require("airtable");
var base = new Airtable({ apiKey: "keyi9N24pFDMwr9YS" }).base(
  "apptj7PUFe5d76gRO"
);

const otherName = (name) => (name === "Frankie" ? "Brittany" : "Frankie");

function Page({ name }) {
  const album = base("Table 1")
    .select({
      view: "Grid view",
    })
    .firstPage(function (err, records) {
      if (err) {
        console.error(err);
        return;
      }
      records.forEach(function (record) {
        console.log("Retrieved", record.get("Album Title"));
      });
    });

  return (
    <div className="Page">
      <h1>Recordmendations</h1>
      <h2>Your recommendation from {otherName(name)}</h2>
      <div>
        {album ? (
          <div />
        ) : (
          <p>
            {otherName(name)} hasn't recommended you anything yet today! Watch
            this space
          </p>
        )}
      </div>
      <h2>Submit a Spotify link to {otherName(name)}'s recommendation</h2>
    </div>
  );
}

export default Page;
