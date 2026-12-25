export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      buyers: {
        Row: {
          area: string
          contact_name: string
          created_at: string
          id: string
          is_sample: boolean
          lat: number | null
          lng: number | null
          phone: string
          plant_name: string
        }
        ComputedFields: never
        Insert: {
          area: string
          contact_name: string
          created_at?: string
          id?: string
          is_sample?: boolean
          lat?: number | null
          lng?: number | null
          phone: string
          plant_name: string
        }
        Update: {
          area?: string
          contact_name?: string
          created_at?: string
          id?: string
          is_sample?: boolean
          lat?: number | null
          lng?: number | null
          phone?: string
          plant_name?: string
        }
        Relationships: []
      }
      catalog_parts: {
        Row: {
          category: string
          description: string
          id: string
          is_sample: boolean
          manufacturer: string
          part_number: string
          part_number_norm: string
          specs: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category: string
          description: string
          id?: string
          is_sample?: boolean
          manufacturer: string
          part_number: string
          part_number_norm: string
          specs?: NonNullable<Json>
        }
        Update: {
          category?: string
          description?: string
          id?: string
          is_sample?: boolean
          manufacturer?: string
          part_number?: string
          part_number_norm?: string
          specs?: NonNullable<Json>
        }
        Relationships: []
      }
      deliveries: {
        Row: {
          created_at: string
          delivered_at: string | null
          id: string
          notes: string | null
          offer_id: string
          pickup_at: string | null
          request_id: string
          runner_name: string
          runner_phone: string
          status: string
          token_hash: string
          vehicle_info: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          notes?: string | null
          offer_id: string
          pickup_at?: string | null
          request_id: string
          runner_name: string
          runner_phone: string
          status?: string
          token_hash: string
          vehicle_info?: string | null
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          notes?: string | null
          offer_id?: string
          pickup_at?: string | null
          request_id?: string
          runner_name?: string
          runner_phone?: string
          status?: string
          token_hash?: string
          vehicle_info?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deliveries_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deliveries_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          actor: Database["public"]["Enums"]["event_actor"]
          at: string
          id: number
          offer_id: string | null
          payload: NonNullable<Json>
          request_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          actor: Database["public"]["Enums"]["event_actor"]
          at?: string
          id?: never
          offer_id?: string | null
          payload?: NonNullable<Json>
          request_id: string
          type: string
        }
        Update: {
          actor?: Database["public"]["Enums"]["event_actor"]
          at?: string
          id?: never
          offer_id?: string | null
          payload?: NonNullable<Json>
          request_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      offers: {
        Row: {
          amended_count: number
          condition: Database["public"]["Enums"]["offer_condition"] | null
          delivery_mode: Database["public"]["Enums"]["delivery_mode"] | null
          distance_bucket: string
          emergency_surcharge_inr: number
          expires_at: string
          id: string
          last_response_key: string | null
          notes: string | null
          part_number_confirmed: string | null
          photo_path: string | null
          quantity_available: number | null
          ready_by: string | null
          request_id: string
          requested_at: string
          responded_at: string | null
          round: number
          source: string
          status: Database["public"]["Enums"]["offer_status"]
          supplier_id: string
          token_hash: string
          token_revoked_at: string | null
          unit_price_inr: number | null
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          amended_count?: number
          condition?: Database["public"]["Enums"]["offer_condition"] | null
          delivery_mode?: Database["public"]["Enums"]["delivery_mode"] | null
          distance_bucket?: string
          expires_at?: string
          id?: string
          last_response_key?: string | null
          notes?: string | null
          part_number_confirmed?: string | null
          photo_path?: string | null
          quantity_available?: number | null
          ready_by?: string | null
          request_id: string
          requested_at?: string
          responded_at?: string | null
          round?: number
          source?: string
          status?: Database["public"]["Enums"]["offer_status"]
          supplier_id: string
          token_hash: string
          token_revoked_at?: string | null
          unit_price_inr?: number | null
          viewed_at?: string | null
        }
        Update: {
          amended_count?: number
          condition?: Database["public"]["Enums"]["offer_condition"] | null
          delivery_mode?: Database["public"]["Enums"]["delivery_mode"] | null
          distance_bucket?: string
          expires_at?: string
          id?: string
          last_response_key?: string | null
          notes?: string | null
          part_number_confirmed?: string | null
          photo_path?: string | null
          quantity_available?: number | null
          ready_by?: string | null
          request_id?: string
          requested_at?: string
          responded_at?: string | null
          round?: number
          source?: string
          status?: Database["public"]["Enums"]["offer_status"]
          supplier_id?: string
          token_hash?: string
          token_revoked_at?: string | null
          viewed_at?: string | null
          unit_price_inr?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "offers_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          hits?: number
          key: string
          window_start: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      request_transitions: {
        Row: {
          actor: Database["public"]["Enums"]["event_actor"]
          from_status: Database["public"]["Enums"]["request_status"]
          to_status: Database["public"]["Enums"]["request_status"]
        }
        ComputedFields: never
        Insert: {
          actor: Database["public"]["Enums"]["event_actor"]
          from_status: Database["public"]["Enums"]["request_status"]
          to_status: Database["public"]["Enums"]["request_status"]
        }
        Update: {
          actor?: Database["public"]["Enums"]["event_actor"]
          from_status?: Database["public"]["Enums"]["request_status"]
          to_status?: Database["public"]["Enums"]["request_status"]
        }
        Relationships: []
      }
      requests: {
        Row: {
          accepted_at: string | null
          accepted_offer_id: string | null
          buyer_baseline_minutes: number | null
          buyer_id: string
          category: string | null
          closed_at: string | null
          created_at: string
          first_offer_at: string | null
          id: string
          idempotency_key: string | null
          ip_hash: string | null
          is_emergency: boolean
          emergency_priority: string | null
          estimated_downtime_cost_inr: number | null
          is_sample: boolean
          machine_ref: string | null
          manufacturer: string | null
          mismatch_count: number
          needed_by: string
          outcome_reason: string | null
          part_number: string | null
          part_number_norm: string | null
          part_text: string
          photo_path: string | null
          quantity: number
          ready_at: string | null
          received_at: string | null
          ref: string
          round: number
          status: Database["public"]["Enums"]["request_status"]
          token_hash: string
          token_revoked_at: string | null
          updated_at: string
          urgency: Database["public"]["Enums"]["urgency"]
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_offer_id?: string | null
          buyer_baseline_minutes?: number | null
          buyer_id: string
          category?: string | null
          closed_at?: string | null
          created_at?: string
          first_offer_at?: string | null
          id?: string
          idempotency_key?: string | null
          ip_hash?: string | null
          is_emergency?: boolean
          emergency_priority?: string | null
          estimated_downtime_cost_inr?: number | null
          is_sample?: boolean
          machine_ref?: string | null
          manufacturer?: string | null
          mismatch_count?: number
          needed_by: string
          outcome_reason?: string | null
          part_number?: string | null
          part_number_norm?: string | null
          part_text: string
          photo_path?: string | null
          quantity: number
          ready_at?: string | null
          received_at?: string | null
          ref?: string
          round?: number
          status?: Database["public"]["Enums"]["request_status"]
          token_hash: string
          token_revoked_at?: string | null
          updated_at?: string
          urgency: Database["public"]["Enums"]["urgency"]
        }
        Update: {
          accepted_at?: string | null
          accepted_offer_id?: string | null
          buyer_baseline_minutes?: number | null
          buyer_id?: string
          category?: string | null
          closed_at?: string | null
          created_at?: string
          first_offer_at?: string | null
          id?: string
          idempotency_key?: string | null
          ip_hash?: string | null
          is_emergency?: boolean
          emergency_priority?: string | null
          estimated_downtime_cost_inr?: number | null
          is_sample?: boolean
          machine_ref?: string | null
          manufacturer?: string | null
          mismatch_count?: number
          needed_by?: string
          outcome_reason?: string | null
          part_number?: string | null
          part_number_norm?: string | null
          part_text?: string
          photo_path?: string | null
          quantity?: number
          ready_at?: string | null
          received_at?: string | null
          ref?: string
          round?: number
          status?: Database["public"]["Enums"]["request_status"]
          token_hash?: string
          token_revoked_at?: string | null
          updated_at?: string
          urgency?: Database["public"]["Enums"]["urgency"]
        }
        Relationships: [
          {
            foreignKeyName: "requests_accepted_same_request"
            columns: ["id", "accepted_offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["request_id", "id"]
          },
          {
            foreignKeyName: "requests_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "buyers"
            referencedColumns: ["id"]
          },
        ]
      }
      sourcing_sessions: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          current_radius_km: number
          current_stage: number
          id: string
          request_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          current_radius_km?: number
          current_stage?: number
          id?: string
          request_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          current_radius_km?: number
          current_stage?: number
          id?: string
          request_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_sessions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_recommendation_feedback: {
        Row: {
          created_at: string
          feedback_type: string
          id: string
          notes: string | null
          operator_id: string
          recommendation_id: string
          request_id: string
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          feedback_type: string
          id?: string
          notes?: string | null
          operator_id: string
          recommendation_id: string
          request_id: string
          supplier_id: string
        }
        Update: {
          created_at?: string
          feedback_type?: string
          id?: string
          notes?: string | null
          operator_id?: string
          recommendation_id?: string
          request_id?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_recommendation_feedback_recommendation_id_fkey"
            columns: ["recommendation_id"]
            isOneToOne: false
            referencedRelation: "supplier_recommendations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_recommendation_feedback_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_recommendation_feedback_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_recommendations: {
        Row: {
          created_at: string
          distance_km: number | null
          distance_source: string
          excluded: boolean
          excluded_reason: string | null
          id: string
          inventory_freshness_state: string
          overall_score: number
          reasons: NonNullable<Json>
          request_id: string
          score_breakdown: NonNullable<Json>
          session_id: string
          stage: number
          supplier_id: string
          weaknesses: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          distance_km?: number | null
          distance_source?: string
          excluded?: boolean
          excluded_reason?: string | null
          id?: string
          inventory_freshness_state?: string
          overall_score: number
          reasons?: NonNullable<Json>
          request_id: string
          score_breakdown?: NonNullable<Json>
          session_id: string
          stage: number
          supplier_id: string
          weaknesses?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          distance_km?: number | null
          distance_source?: string
          excluded?: boolean
          excluded_reason?: string | null
          id?: string
          inventory_freshness_state?: string
          overall_score?: number
          reasons?: NonNullable<Json>
          request_id?: string
          score_breakdown?: NonNullable<Json>
          session_id?: string
          stage?: number
          supplier_id?: string
          weaknesses?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "supplier_recommendations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_recommendations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sourcing_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_recommendations_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          area: string
          brands: string[]
          categories: string[]
          contact_name: string | null
          created_at: string
          gst_number: string | null
          id: string
          is_sample: boolean
          lat: number | null
          lng: number | null
          name: string
          phone: string
          status: string
          type: Database["public"]["Enums"]["supplier_type"]
          verification_note: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          area: string
          brands?: string[]
          categories?: string[]
          contact_name?: string | null
          created_at?: string
          gst_number?: string | null
          id?: string
          is_sample?: boolean
          lat?: number | null
          lng?: number | null
          name: string
          phone: string
          status?: string
          type: Database["public"]["Enums"]["supplier_type"]
          verification_note?: string | null
          verified_at?: string | null
        }
        Update: {
          address?: string | null
          area?: string
          brands?: string[]
          categories?: string[]
          contact_name?: string | null
          created_at?: string
          gst_number?: string | null
          id?: string
          is_sample?: boolean
          lat?: number | null
          lng?: number | null
          name?: string
          phone?: string
          status?: string
          type?: Database["public"]["Enums"]["supplier_type"]
          verification_note?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      supplier_stats: {
        Row: {
          avg_response_min: number | null
          confirmed: number | null
          offers_sent: number | null
          supplier_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_offer: {
        Args: { p_offer_id: string; p_request_id: string }
        Returns: undefined
      }
      apply_transition: {
        Args: {
          p_actor: Database["public"]["Enums"]["event_actor"]
          p_request_id: string
          p_to: Database["public"]["Enums"]["request_status"]
        }
        Returns: Database["public"]["Enums"]["request_status"]
      }
      cancel_request: {
        Args: {
          p_actor: Database["public"]["Enums"]["event_actor"]
          p_request_id: string
        }
        Returns: undefined
      }
      create_offers: {
        Args: {
          p_request_id: string
          p_supplier_ids: string[]
          p_token_hashes: string[]
        }
        Returns: {
          out_expires_at: string
          out_offer_id: string
          out_supplier_id: string
        }[]
      }
      create_request: {
        Args: { p: Json; p_ip_hash: string; p_token_hash: string }
        Returns: {
          out_id: string
          out_ref: string
        }[]
      }
      hit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      is_operator: { Args: Record<PropertyKey, never>; Returns: boolean }
      log_event: {
        Args: {
          p_offer_id: string
          p_payload: Json
          p_request_id: string
          p_type: string
        }
        Returns: undefined
      }
      mark_outcome: {
        Args: {
          p_actor?: Database["public"]["Enums"]["event_actor"]
          p_outcome: string
          p_reason: string
          p_request_id: string
        }
        Returns: Database["public"]["Enums"]["request_status"]
      }
      metrics_summary: { Args: { p_include_sample?: boolean }; Returns: Json }
      new_ref: { Args: Record<PropertyKey, never>; Returns: string }
      normalize_part_number: { Args: { p: string }; Returns: string }
      record_offer_response: {
        Args: {
          p_actor: Database["public"]["Enums"]["event_actor"]
          p_condition: Database["public"]["Enums"]["offer_condition"]
          p_decision: string
          p_idempotency_key: string
          p_mode: Database["public"]["Enums"]["delivery_mode"]
          p_notes: string
          p_offer_id: string
          p_part_number: string
          p_photo_path: string
          p_price: number
          p_qty: number
          p_ready_by: string
          p_source: string
        }
        Returns: string
      }
      replace_token: {
        Args: {
          p_actor?: Database["public"]["Enums"]["event_actor"]
          p_id: string
          p_kind: string
          p_new_hash: string
        }
        Returns: undefined
      }
      search_parts: {
        Args: { max_rows?: number; q: string }
        Returns: {
          category: string
          description: string
          id: string
          manufacturer: string
          part_number: string
          score: number
        }[]
      }
      set_offer_status: {
        Args: {
          p_offer_id: string
          p_to: Database["public"]["Enums"]["offer_status"]
        }
        Returns: undefined
      }
      set_request_sample: {
        Args: { p_is_sample: boolean; p_request_id: string }
        Returns: undefined
      }
      set_request_status: {
        Args: {
          p_request_id: string
          p_to: Database["public"]["Enums"]["request_status"]
        }
        Returns: Database["public"]["Enums"]["request_status"]
      }
      update_offer_meta: {
        Args: { p_distance_bucket: string; p_offer_id: string }
        Returns: undefined
      }
    }
    Enums: {
      delivery_mode: "pickup" | "delivery"
      event_actor: "buyer" | "supplier" | "operator" | "system"
      offer_condition: "new_sealed" | "new_open" | "refurbished"
      offer_status:
        | "requested"
        | "confirmed"
        | "declined"
        | "no_reply"
        | "accepted"
        | "not_selected"
        | "withdrawn"
      request_status:
        | "NEW"
        | "SOURCING"
        | "OFFER_RECEIVED"
        | "ACCEPTED"
        | "READY"
        | "RECEIVED"
        | "CLOSED_FITTED"
        | "CLOSED_MISMATCH"
        | "NO_SUPPLY"
        | "CANCELLED"
      supplier_type: "dealer" | "repair_shop" | "factory"
      urgency: "now" | "today" | "this_week"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      delivery_mode: ["pickup", "delivery"],
      event_actor: ["buyer", "supplier", "operator", "system"],
      offer_condition: ["new_sealed", "new_open", "refurbished"],
      offer_status: [
        "requested",
        "confirmed",
        "declined",
        "no_reply",
        "accepted",
        "not_selected",
        "withdrawn",
      ],
      request_status: [
        "NEW",
        "SOURCING",
        "OFFER_RECEIVED",
        "ACCEPTED",
        "READY",
        "RECEIVED",
        "CLOSED_FITTED",
        "CLOSED_MISMATCH",
        "NO_SUPPLY",
        "CANCELLED",
      ],
      supplier_type: ["dealer", "repair_shop", "factory"],
      urgency: ["now", "today", "this_week"],
    },
  },
} as const
