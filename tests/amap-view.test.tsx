// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AMapView from '../src/features/tracks/AMapView';
const mocks=vi.hoisted(()=>({load:vi.fn(),convert:vi.fn(),destroy:vi.fn(),fit:vi.fn(),close:vi.fn(),add:vi.fn(),remove:vi.fn()}));
vi.mock('../src/features/tracks/amap',()=>({loadAMap:mocks.load,convertGPS:mocks.convert}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const p={id:'a',ns:'a',ownerId:'a',pending:false,latitude:30,longitude:104,accuracy:10,capturedAt:1000,segmentId:'x',source:'android' as const,coordinateSystem:'WGS84' as const};
function setup(){
 class Overlay{on=vi.fn();constructor(public options:unknown){}}
 const map={addControl:vi.fn(),on:vi.fn(),add:mocks.add,remove:mocks.remove,setFitView:mocks.fit,destroy:mocks.destroy};
 const api={Map:class{constructor(){return map;}},Scale:class{},ToolBar:class{},Pixel:class{},InfoWindow:class{close=mocks.close;setContent=vi.fn();open=vi.fn();},CircleMarker:Overlay,Circle:Overlay,Polyline:Overlay};
 mocks.load.mockResolvedValue(api);mocks.convert.mockResolvedValue([[104.01,30.01]]);
 return map;
}
it('draws converted points and keeps overlays and camera stable on stationary refresh',async()=>{
 setup(); const view=render(<AMapView points={[p]} ownerId="a"/>);
 await waitFor(()=>expect(mocks.add).toHaveBeenCalledTimes(1));
 expect(mocks.add.mock.calls[0][0][0].options.center).toEqual([104.01,30.01]);
 const closes=mocks.close.mock.calls.length;
 view.rerender(<AMapView points={[{...p}]} ownerId="a"/>);
 expect(mocks.add).toHaveBeenCalledTimes(1);expect(mocks.close).toHaveBeenCalledTimes(closes);
 expect(mocks.fit).toHaveBeenCalledTimes(1);
 view.unmount();expect(mocks.destroy).toHaveBeenCalledTimes(1);
});
it('shows a retry when the official SDK fails',async()=>{
 mocks.load.mockRejectedValue(new Error('network'));
 render(<AMapView points={[]} ownerId="a"/>);
 await screen.findByText(/高德地图加载失败/);
 fireEvent.click(screen.getByText('重试高德地图'));
 await waitFor(()=>expect(mocks.load).toHaveBeenCalledTimes(2));
});
it('does not draw after an unmount during asynchronous conversion',async()=>{
 setup();let resolve!:(v:number[][])=>void;
 mocks.convert.mockReturnValue(new Promise(r=>{resolve=r;}));
 const view=render(<AMapView points={[p]} ownerId="a"/>);
 await waitFor(()=>expect(mocks.convert).toHaveBeenCalled());
 view.unmount();await act(async()=>resolve([[104.01,30.01]]));
 expect(mocks.add).not.toHaveBeenCalled();
});
