import mongoose, { Document, Schema } from 'mongoose';

export interface IGeneratedForm extends Document {
  userId: mongoose.Types.ObjectId;
  formId: string;
  draft: any;
  chatHistory: Array<{ role: string; content: string }>;
  createdAt: Date;
  updatedAt: Date;
}

const GeneratedFormSchema = new Schema<IGeneratedForm>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    formId: { type: String, required: true, index: true },
    draft: { type: Schema.Types.Mixed, required: true },
    chatHistory: { 
      type: [{ role: String, content: String }], 
      default: [] 
    },
  },
  { timestamps: true }
);

export default mongoose.models.GeneratedForm || mongoose.model<IGeneratedForm>('GeneratedForm', GeneratedFormSchema);