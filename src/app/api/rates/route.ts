// app/api/rates/route.ts
import { NextRequest, NextResponse } from "next/server";
import pool from "@/lib/db";

const PRICE_COLUMNS = Array.from({ length: 16 }, (_, i) => `p${i + 1}`);

const shape = (r: any) => ({
  id:          r.id,
  fromLocId:   r.from_loc_id,
  toLocId:     r.to_loc_id,
  vehicleId:   r.vehicle_id,
  fromLocName: r.from_loc_name,
  toLocName:   r.to_loc_name,
  vehicleName: r.vehicle_name,
  ...Object.fromEntries(PRICE_COLUMNS.map(column => [column, r[column]])),
  onDemand: r.on_demand,
  active:   r.active,
});

const JOIN = `
  SELECT r.*,
    fl.name AS from_loc_name,
    tl.name AS to_loc_name,
    v.name  AS vehicle_name
  FROM rates r
  JOIN locations fl ON r.from_loc_id = fl.id
  JOIN locations tl ON r.to_loc_id   = tl.id
  JOIN vehicles   v ON r.vehicle_id  = v.id
`;

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams;
  let q = JOIN + " WHERE 1=1";
  const params: any[] = [];
  if (sp.get("from"))    { params.push(sp.get("from"));    q += ` AND r.from_loc_id=$${params.length}`; }
  if (sp.get("to"))      { params.push(sp.get("to"));      q += ` AND r.to_loc_id=$${params.length}`; }
  if (sp.get("vehicle")) { params.push(sp.get("vehicle")); q += ` AND r.vehicle_id=$${params.length}`; }
  q += " ORDER BY fl.name, tl.name, v.name";
  const { rows } = await pool.query(q, params);
  return NextResponse.json(rows.map(shape));
}

export async function POST(req: NextRequest) {
  const b = await req.json();
  const prices = PRICE_COLUMNS.map(column => b.onDemand ? null : b[column] ?? null);
  const pricePlaceholders = PRICE_COLUMNS.map((_, i) => `$${i + 5}`);
  const priceUpdates = PRICE_COLUMNS.map((column, i) => `${column}=$${i + 5}`);
  const { rows } = await pool.query(
    `INSERT INTO rates (id,from_loc_id,to_loc_id,vehicle_id,${PRICE_COLUMNS.join(",")},on_demand,active)
     VALUES ($1,$2,$3,$4,${pricePlaceholders.join(",")},$${PRICE_COLUMNS.length + 5},$${PRICE_COLUMNS.length + 6})
     ON CONFLICT (from_loc_id,to_loc_id,vehicle_id) DO UPDATE
       SET ${priceUpdates.join(",")},on_demand=$${PRICE_COLUMNS.length + 5},active=$${PRICE_COLUMNS.length + 6}
     RETURNING id`,
    [b.id,b.fromLocId,b.toLocId,b.vehicleId,...prices,b.onDemand??false,b.active??true]
  );
  const { rows: full } = await pool.query(JOIN + " WHERE r.id=$1", [rows[0].id]);
  return NextResponse.json(shape(full[0]));
}

export async function PUT(req: NextRequest) {
  const b = await req.json();
  const prices = PRICE_COLUMNS.map(column => b.onDemand ? null : b[column] ?? null);
  const priceUpdates = PRICE_COLUMNS.map((column, i) => `${column}=$${i + 5}`);
  await pool.query(
    `UPDATE rates SET
       from_loc_id=$2,to_loc_id=$3,vehicle_id=$4,
       ${priceUpdates.join(",")},
       on_demand=$${PRICE_COLUMNS.length + 5},active=$${PRICE_COLUMNS.length + 6}
     WHERE id=$1`,
    [b.id,b.fromLocId,b.toLocId,b.vehicleId,...prices,b.onDemand??false,b.active??true]
  );
  const { rows } = await pool.query(JOIN + " WHERE r.id=$1", [b.id]);
  return NextResponse.json(shape(rows[0]));
}

export async function DELETE(req: NextRequest) {
  const id = new URL(req.url).searchParams.get("id");
  await pool.query("DELETE FROM rates WHERE id=$1", [id]);
  return NextResponse.json({ success: true });
}