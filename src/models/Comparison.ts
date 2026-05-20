import mongoose, { Document, Schema } from 'mongoose';

export interface IComparison extends Document {
  userId: mongoose.Types.ObjectId;
  analysisId1: mongoose.Types.ObjectId;
  analysisId2: mongoose.Types.ObjectId;
  summary: string;
  detailedReport: string;
}

const comparisonSchema = new Schema<IComparison>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    analysisId1: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
    },
    analysisId2: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
    },
    summary: {
      type: String,
      required: true,
    },
    detailedReport: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

export default mongoose.model<IComparison>('Comparison', comparisonSchema);