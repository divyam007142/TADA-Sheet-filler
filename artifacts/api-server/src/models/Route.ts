import { mongoose } from "../lib/mongodb.js";

const routeSchema = new mongoose.Schema(
  {
    from: { type: String, required: true },
    to: { type: String, required: true },
    distance: { type: Number, required: true },
    formula: { type: String, default: null },
    notes: { type: String, default: null },
    lodgingRate: { type: Number, default: null },
    dietaryRate: { type: Number, default: null },
    usageCount: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: "createdAt", updatedAt: false } }
);

routeSchema.index({ from: 1, to: 1 });

export interface IRoute {
  _id: mongoose.Types.ObjectId;
  from: string;
  to: string;
  distance: number;
  formula: string | null;
  notes: string | null;
  lodgingRate: number | null;
  dietaryRate: number | null;
  usageCount: number;
  createdAt: Date;
}

export const RouteModel = mongoose.model<IRoute>("Route", routeSchema);

export function routeToJson(doc: IRoute & { _id: mongoose.Types.ObjectId }) {
  return {
    id: doc._id.toString(),
    from: doc.from,
    to: doc.to,
    distance: doc.distance,
    formula: doc.formula ?? null,
    notes: doc.notes ?? null,
    lodgingRate: doc.lodgingRate ?? null,
    dietaryRate: doc.dietaryRate ?? null,
    usageCount: doc.usageCount ?? 0,
    createdAt: doc.createdAt.toISOString(),
  };
}
