// @vitest-environment jsdom
import { render,fireEvent,screen,cleanup } from "@testing-library/react";
import { expect,it,vi } from "vitest";
import TrackMap from "../src/features/tracks/TrackMap";
vi.mock("leaflet",async()=>{
 const real=await vi.importActual<typeof import("leaflet")>("leaflet");
 real.Browser.svg=true;
 return {...real,map:(host:HTMLElement,options:unknown)=>real.map(host,{...(options as object),preferCanvas:false})};
});
it("keeps a marker popup open across a stationary refresh",()=>{
 const p={id:"a",ns:"a",ownerId:"a",pending:false,latitude:30,longitude:104,accuracy:10,capturedAt:Date.now(),segmentId:"x",source:"android" as const,coordinateSystem:"WGS84" as const};
 const view=render(<TrackMap points={[p]} ownerId="a"/>);
 try {
  const marker=document.querySelector(".leaflet-interactive")!;
  fireEvent.click(marker);
  expect(screen.getByText(/精度 10 米/)).toBeTruthy();
  view.rerender(<TrackMap points={[{...p}]} ownerId="a"/>);
  expect(screen.getByText(/精度 10 米/)).toBeTruthy();
 }finally{cleanup();}
});
