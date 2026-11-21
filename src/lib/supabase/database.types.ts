
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "guide_steps": {
                  Row: {
                    "body": string,"guide_id": string,"id": string,"image_alt": string | null,"image_caption": string | null,"image_path": string | null,"position": number,"reference_label": string | null,"reference_url": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"guide_id": string,"id"?: string,"image_alt"?: string | null,"image_caption"?: string | null,"image_path"?: string | null,"position": number,"reference_label"?: string | null,"reference_url"?: string | null,"title": string
                  }
                  Update: {
                    "body"?: string,"guide_id"?: string,"id"?: string,"image_alt"?: string | null,"image_caption"?: string | null,"image_path"?: string | null,"position"?: number,"reference_label"?: string | null,"reference_url"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "guide_steps_guide_id_fkey"
      columns: ["guide_id"]
isOneToOne: false
      referencedRelation: "guides"
      referencedColumns: ["id"]
    }
                  ]
                },"guide_supplies": {
                  Row: {
                    "compatibility_note": string | null,"guide_id": string,"id": string,"kind": string,"name": string,"position": number,"quantity_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "compatibility_note"?: string | null,"guide_id": string,"id"?: string,"kind": string,"name": string,"position": number,"quantity_note"?: string | null
                  }
                  Update: {
                    "compatibility_note"?: string | null,"guide_id"?: string,"id"?: string,"kind"?: string,"name"?: string,"position"?: number,"quantity_note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "guide_supplies_guide_id_fkey"
      columns: ["guide_id"]
isOneToOne: false
      referencedRelation: "guides"
      referencedColumns: ["id"]
    }
                  ]
                },"guides": {
                  Row: {
                    "compatibility_example": string | null,"compatibility_image_alt": string | null,"compatibility_image_caption": string | null,"compatibility_image_path": string | null,"compatibility_text": string | null,"compatibility_title": string | null,"created_at": string,"difficulty": string,"help_link_label": string | null,"help_text": string | null,"help_url": string | null,"id": string,"introduction": string,"pre_ride_checks": (string)[],"slug": string,"source_label": string | null,"source_url": string | null,"status": string,"summary": string,"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "compatibility_example"?: string | null,"compatibility_image_alt"?: string | null,"compatibility_image_caption"?: string | null,"compatibility_image_path"?: string | null,"compatibility_text"?: string | null,"compatibility_title"?: string | null,"created_at"?: string,"difficulty": string,"help_link_label"?: string | null,"help_text"?: string | null,"help_url"?: string | null,"id"?: string,"introduction": string,"pre_ride_checks"?: (string)[],"slug": string,"source_label"?: string | null,"source_url"?: string | null,"status"?: string,"summary": string,"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "compatibility_example"?: string | null,"compatibility_image_alt"?: string | null,"compatibility_image_caption"?: string | null,"compatibility_image_path"?: string | null,"compatibility_text"?: string | null,"compatibility_title"?: string | null,"created_at"?: string,"difficulty"?: string,"help_link_label"?: string | null,"help_text"?: string | null,"help_url"?: string | null,"id"?: string,"introduction"?: string,"pre_ride_checks"?: (string)[],"slug"?: string,"source_label"?: string | null,"source_url"?: string | null,"status"?: string,"summary"?: string,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"repair_provider_services": {
                  Row: {
                    "provider_id": string,"service_guide_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "provider_id": string,"service_guide_id": string
                  }
                  Update: {
                    "provider_id"?: string,"service_guide_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "repair_provider_services_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "repair_providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_provider_services_service_guide_id_fkey"
      columns: ["service_guide_id"]
isOneToOne: false
      referencedRelation: "repair_services"
      referencedColumns: ["guide_id"]
    }
                  ]
                },"repair_providers": {
                  Row: {
                    "city": string,"created_at": string,"id": string,"is_listed": boolean,"kind": string,"name": string,"phone": string | null,"photo_alt": string | null,"photo_path": string | null,"state": string,"street_address": string,"updated_at": string,"version": number,"visit_notes": string | null,"website": string | null,"zip": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city": string,"created_at"?: string,"id"?: string,"is_listed"?: boolean,"kind": string,"name": string,"phone"?: string | null,"photo_alt"?: string | null,"photo_path"?: string | null,"state": string,"street_address": string,"updated_at"?: string,"version"?: number,"visit_notes"?: string | null,"website"?: string | null,"zip": string
                  }
                  Update: {
                    "city"?: string,"created_at"?: string,"id"?: string,"is_listed"?: boolean,"kind"?: string,"name"?: string,"phone"?: string | null,"photo_alt"?: string | null,"photo_path"?: string | null,"state"?: string,"street_address"?: string,"updated_at"?: string,"version"?: number,"visit_notes"?: string | null,"website"?: string | null,"zip"?: string
                  }
                  Relationships: [
                    
                  ]
                },"repair_services": {
                  Row: {
                    "guide_id": string,"key": string,"label": string
                  }
                  ComputedFields: never
                  Insert: {
                    "guide_id": string,"key": string,"label": string
                  }
                  Update: {
                    "guide_id"?: string,"key"?: string,"label"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "repair_services_guide_id_fkey"
      columns: ["guide_id"]
isOneToOne: true
      referencedRelation: "guides"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "enable_guide_editor":
{ Args: { "p_email": string }; Returns: string
                           },
"is_guide_editor":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"list_guide_editors":
{ Args: { "p_offset"?: number }; Returns: {
              "added_at": string,"email": string
            }[]
                           },
"save_guide":
{ Args: { "document": Json,"expected_version": number,"guide_id": string,"result_status": string }; Returns: Json
                           },
"save_provider":
{ Args: { "document": Json,"expected_version": number,"provider_id": string,"service_ids": (string)[] }; Returns: Json
                           },
"search_editor_guides":
{ Args: { "guide_status": string,"search_text": string }; Returns: {
              "compatibility_example": string | null,
"compatibility_image_alt": string | null,
"compatibility_image_caption": string | null,
"compatibility_image_path": string | null,
"compatibility_text": string | null,
"compatibility_title": string | null,
"created_at": string,
"difficulty": string,
"help_link_label": string | null,
"help_text": string | null,
"help_url": string | null,
"id": string,
"introduction": string,
"pre_ride_checks": (string)[],
"slug": string,
"source_label": string | null,
"source_url": string | null,
"status": string,
"summary": string,
"title": string,
"updated_at": string,
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "guides"
        isOneToOne: false
        isSetofReturn: true
      } },
"search_published_guides":
{ Args: { "search_text": string }; Returns: {
              "compatibility_example": string | null,
"compatibility_image_alt": string | null,
"compatibility_image_caption": string | null,
"compatibility_image_path": string | null,
"compatibility_text": string | null,
"compatibility_title": string | null,
"created_at": string,
"difficulty": string,
"help_link_label": string | null,
"help_text": string | null,
"help_url": string | null,
"id": string,
"introduction": string,
"pre_ride_checks": (string)[],
"slug": string,
"source_label": string | null,
"source_url": string | null,
"status": string,
"summary": string,
"title": string,
"updated_at": string,
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "guides"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_provider_visibility":
{ Args: { "expected_version": number,"listed": boolean,"provider_id": string }; Returns: Json
                           },
"unpublish_guide":
{ Args: { "expected_version": number,"guide_id": string }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
