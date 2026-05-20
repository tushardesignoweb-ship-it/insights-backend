import mongoose, { Document, Schema } from 'mongoose';

export interface IAnalysis extends Document {
  userId: mongoose.Types.ObjectId;
  uploadId?: mongoose.Types.ObjectId;
  formId?: string;
  source: 'upload' | 'google_form';
  summary: string;
  detailedReport?: string;
  responsesTable?: string;
  markdownReport?: string;
  chatHistory?: Array<{
    role: 'user' | 'assistant';
    content: string;
    createdAt?: Date;
  }>;
  draftedActions?: Array<{
    email: string;
    sentiment: 'positive' | 'negative' | 'neutral';
    draft: string;
    reason: string;
  }>;
  charts?: {
    sentiment: { label: string; value: number }[];
  };
  isPublic?: boolean;
}

const analysisSchema = new Schema<IAnalysis>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    uploadId: {
      type: Schema.Types.ObjectId,
      ref: 'Upload',
      required: false,
    },
    formId: {
      type: String,
      required: false,
    },
    source: {
      type: String,
      enum: ['upload', 'google_form'],
      default: 'upload',
    },
    summary: {
      type: String,
      required: true,
    },
    detailedReport: {
      type: String,
    },
    responsesTable: {
      type: String,
    },
    chatHistory: [{
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
  }],
  draftedActions: [{
    email: { type: String, required: true },
    sentiment: { type: String, enum: ['positive', 'negative', 'neutral'], required: true },
    draft: { type: String, required: true },
    reason: { type: String, required: true }
  }],
  charts: {
    sentiment: [{
      label: { type: String, required: true },
      value: { type: Number, required: true }
    }]
  },
  isPublic: {
    type: Boolean,
    default: false,
  },
  markdownReport: {
      type: String,
    },
  },
  { timestamps: true }
);

export default mongoose.model<IAnalysis>('Analysis', analysisSchema);
