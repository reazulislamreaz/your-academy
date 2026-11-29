-- AlterTable
ALTER TABLE "topic_upload_batches" ADD COLUMN     "grand_child_category_id" UUID;

-- AlterTable
ALTER TABLE "topic_questions" ADD COLUMN     "grand_child_category_id" UUID;

-- CreateIndex
CREATE INDEX "topic_upload_batches_grand_child_category_id_idx" ON "topic_upload_batches"("grand_child_category_id");

-- CreateIndex
CREATE INDEX "topic_questions_grand_child_category_id_sort_order_id_idx" ON "topic_questions"("grand_child_category_id", "sort_order", "id");

-- AddForeignKey
ALTER TABLE "topic_upload_batches" ADD CONSTRAINT "topic_upload_batches_grand_child_category_id_fkey" FOREIGN KEY ("grand_child_category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topic_questions" ADD CONSTRAINT "topic_questions_grand_child_category_id_fkey" FOREIGN KEY ("grand_child_category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

