# Modular Vehicle Assets — Honest Inventory & Drop-In Record

## Current Bundled Assets
- `public/models/bike.glb` — **Bundled** external motorcycle GLB (used by Royal Bullet 350, Sports Bikes, etc.).
- All other vehicle slots (`sedan`, `suv`, `sports`, `luxury`, `taxi`, `auto`, `truck`, `bus`, `police`) currently use the upgraded **modular procedural rigs** built in `src/game/underworld/vehicleBuilder.ts` with real named detachable components (`FrontBumper`, `RearBumper`, `Hood`, `Trunk`, `Windshield`, `RearWindow`, `Mirror_L`, `Mirror_R`, `Headlight_L`, `Headlight_R`, `Taillight_L`, `Taillight_R`, `SteeringWheel`, `DriverSeat`, `PassengerSeat`, `Wheel_FL/FR/RL/RR`) and real hinge-pivoted doors (`DoorHinge_FL` -> `Door_FL`, `DoorHinge_FR` -> `Door_FR`).

## Expected Drop-In GLB Paths (When External CC0/Licensed Models Are Added)
- `public/assets/vehicles/cars/sedan/sedan.glb`
- `public/assets/vehicles/cars/sedan/taxi.glb`
- `public/assets/vehicles/cars/suv/suv.glb`
- `public/assets/vehicles/cars/sports/sports_car.glb`
- `public/assets/vehicles/cars/luxury/luxury_sedan.glb`
- `public/assets/vehicles/motorcycles/sports/sports_bike.glb`
- `public/assets/vehicles/motorcycles/street/street_bike.glb`
- `public/assets/vehicles/motorcycles/cruiser/cruiser.glb`
- `public/assets/vehicles/trucks/cargo_truck.glb`
- `public/assets/vehicles/buses/city_bus.glb`
- `public/assets/vehicles/police/police_cruiser.glb`

Each uploaded GLB is automatically inspected by `VehicleAssetValidator.ts` and mapped via `VehicleNodeMapper.ts`. Missing nodes are reported honestly without fabricating detachments or animations.

## Asset License Table
| Path | Creator | License | Status |
|---|---|---|---|
| `/models/bike.glb` | Existing bundled asset | Project supplied | Active |
| `/assets/vehicles/**/*.glb` | *Pending upload* | CC0 / Commercial license required | Using modular procedural rigs |
