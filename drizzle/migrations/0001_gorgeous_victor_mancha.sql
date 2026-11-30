CREATE TABLE "customization_ingredient_deltas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customization_option_id" uuid NOT NULL,
	"product_id" uuid,
	"ingredient_id" uuid NOT NULL,
	"delta_quantity" integer DEFAULT 0 NOT NULL,
	"replaces_ingredient_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customization_deltas_quantity_non_negative" CHECK ("customization_ingredient_deltas"."delta_quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "customization_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"price_adjustment_paise" integer DEFAULT 0 NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customization_options_slug_unique" UNIQUE("slug"),
	CONSTRAINT "customization_options_type_check" CHECK ("customization_options"."type" in ('size', 'addon', 'substitution')),
	CONSTRAINT "customization_options_price_non_negative" CHECK ("customization_options"."price_adjustment_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_item_customizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_item_id" uuid NOT NULL,
	"customization_option_id" uuid,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"price_adjustment_paise" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_item_customizations_price_non_negative" CHECK ("order_item_customizations"."price_adjustment_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "product_customizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"customization_option_id" uuid NOT NULL,
	"price_adjustment_paise" integer,
	"is_default" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "selected_size" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "customizations_summary" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "customizations" jsonb;--> statement-breakpoint
ALTER TABLE "customization_ingredient_deltas" ADD CONSTRAINT "customization_ingredient_deltas_customization_option_id_customization_options_id_fk" FOREIGN KEY ("customization_option_id") REFERENCES "public"."customization_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customization_ingredient_deltas" ADD CONSTRAINT "customization_ingredient_deltas_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customization_ingredient_deltas" ADD CONSTRAINT "customization_ingredient_deltas_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customization_ingredient_deltas" ADD CONSTRAINT "customization_ingredient_deltas_replaces_ingredient_id_ingredients_id_fk" FOREIGN KEY ("replaces_ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_customizations" ADD CONSTRAINT "order_item_customizations_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_customizations" ADD CONSTRAINT "order_item_customizations_customization_option_id_customization_options_id_fk" FOREIGN KEY ("customization_option_id") REFERENCES "public"."customization_options"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_customizations" ADD CONSTRAINT "product_customizations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_customizations" ADD CONSTRAINT "product_customizations_customization_option_id_customization_options_id_fk" FOREIGN KEY ("customization_option_id") REFERENCES "public"."customization_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customization_deltas_option_id_idx" ON "customization_ingredient_deltas" USING btree ("customization_option_id");--> statement-breakpoint
CREATE INDEX "customization_deltas_product_id_idx" ON "customization_ingredient_deltas" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "customization_deltas_ingredient_id_idx" ON "customization_ingredient_deltas" USING btree ("ingredient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customization_options_slug_idx" ON "customization_options" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "customization_options_type_idx" ON "customization_options" USING btree ("type");--> statement-breakpoint
CREATE INDEX "order_item_customizations_item_id_idx" ON "order_item_customizations" USING btree ("order_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_customizations_prod_opt_idx" ON "product_customizations" USING btree ("product_id","customization_option_id");--> statement-breakpoint
CREATE INDEX "product_customizations_product_id_idx" ON "product_customizations" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "product_customizations_option_id_idx" ON "product_customizations" USING btree ("customization_option_id");