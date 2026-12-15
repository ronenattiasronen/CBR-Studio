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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      broad_questions: {
        Row: {
          created_at: string | null
          id: string
          model_id: string
          question_text: string
          sort_order: number | null
          weight: number | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          model_id: string
          question_text: string
          sort_order?: number | null
          weight?: number | null
        }
        Update: {
          created_at?: string | null
          id?: string
          model_id?: string
          question_text?: string
          sort_order?: number | null
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "broad_questions_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "cbr_models"
            referencedColumns: ["id"]
          },
        ]
      }
      case_values: {
        Row: {
          case_id: string
          id: string
          normalized_value: number
          parameter_id: string
          raw_value: string
        }
        Insert: {
          case_id: string
          id?: string
          normalized_value: number
          parameter_id: string
          raw_value: string
        }
        Update: {
          case_id?: string
          id?: string
          normalized_value?: number
          parameter_id?: string
          raw_value?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_values_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_values_parameter_id_fkey"
            columns: ["parameter_id"]
            isOneToOne: false
            referencedRelation: "parameters"
            referencedColumns: ["id"]
          },
        ]
      }
      cases: {
        Row: {
          created_at: string
          id: string
          label: string | null
          model_id: string
          outcome: boolean
          outcome_label: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          label?: string | null
          model_id: string
          outcome: boolean
          outcome_label?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          label?: string | null
          model_id?: string
          outcome?: boolean
          outcome_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cases_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "cbr_models"
            referencedColumns: ["id"]
          },
        ]
      }
      cbr_models: {
        Row: {
          created_at: string
          description: string | null
          domain: string | null
          id: string
          name: string
          outcome_description: string | null
          updated_at: string
          weight_method: Database["public"]["Enums"]["weight_method"] | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          domain?: string | null
          id?: string
          name: string
          outcome_description?: string | null
          updated_at?: string
          weight_method?: Database["public"]["Enums"]["weight_method"] | null
        }
        Update: {
          created_at?: string
          description?: string | null
          domain?: string | null
          id?: string
          name?: string
          outcome_description?: string | null
          updated_at?: string
          weight_method?: Database["public"]["Enums"]["weight_method"] | null
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          content: string
          context: string | null
          created_at: string
          id: string
          model_id: string | null
          role: string
        }
        Insert: {
          content: string
          context?: string | null
          created_at?: string
          id?: string
          model_id?: string | null
          role: string
        }
        Update: {
          content?: string
          context?: string | null
          created_at?: string
          id?: string
          model_id?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "cbr_models"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_jobs: {
        Row: {
          created_at: string
          error: string | null
          id: string
          model_id: string | null
          progress: number | null
          result_json: Json | null
          status: string
          step: string | null
          sub_niche: string
          updated_at: string
          warning: string | null
        }
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          model_id?: string | null
          progress?: number | null
          result_json?: Json | null
          status?: string
          step?: string | null
          sub_niche: string
          updated_at?: string
          warning?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          model_id?: string | null
          progress?: number | null
          result_json?: Json | null
          status?: string
          step?: string | null
          sub_niche?: string
          updated_at?: string
          warning?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "generation_jobs_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "cbr_models"
            referencedColumns: ["id"]
          },
        ]
      }
      parameters: {
        Row: {
          created_at: string
          data_type: Database["public"]["Enums"]["parameter_type"]
          description: string | null
          id: string
          learned_weight: number | null
          max_value: number | null
          min_value: number | null
          model_id: string
          name: string
          possible_values: string[] | null
          sort_order: number | null
        }
        Insert: {
          created_at?: string
          data_type?: Database["public"]["Enums"]["parameter_type"]
          description?: string | null
          id?: string
          learned_weight?: number | null
          max_value?: number | null
          min_value?: number | null
          model_id: string
          name: string
          possible_values?: string[] | null
          sort_order?: number | null
        }
        Update: {
          created_at?: string
          data_type?: Database["public"]["Enums"]["parameter_type"]
          description?: string | null
          id?: string
          learned_weight?: number | null
          max_value?: number | null
          min_value?: number | null
          model_id?: string
          name?: string
          possible_values?: string[] | null
          sort_order?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "parameters_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "cbr_models"
            referencedColumns: ["id"]
          },
        ]
      }
      question_parameter_mappings: {
        Row: {
          id: string
          parameter_id: string
          question_id: string
        }
        Insert: {
          id?: string
          parameter_id: string
          question_id: string
        }
        Update: {
          id?: string
          parameter_id?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_parameter_mappings_parameter_id_fkey"
            columns: ["parameter_id"]
            isOneToOne: false
            referencedRelation: "parameters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_parameter_mappings_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "broad_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      solution_values: {
        Row: {
          id: string
          normalized_value: number
          parameter_id: string
          raw_value: string
          solution_id: string
        }
        Insert: {
          id?: string
          normalized_value: number
          parameter_id: string
          raw_value: string
          solution_id: string
        }
        Update: {
          id?: string
          normalized_value?: number
          parameter_id?: string
          raw_value?: string
          solution_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_values_parameter_id_fkey"
            columns: ["parameter_id"]
            isOneToOne: false
            referencedRelation: "parameters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solution_values_solution_id_fkey"
            columns: ["solution_id"]
            isOneToOne: false
            referencedRelation: "solutions"
            referencedColumns: ["id"]
          },
        ]
      }
      solutions: {
        Row: {
          created_at: string
          description: string | null
          external_id: string | null
          id: string
          metadata: Json | null
          model_id: string
          name: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          external_id?: string | null
          id?: string
          metadata?: Json | null
          model_id: string
          name: string
        }
        Update: {
          created_at?: string
          description?: string | null
          external_id?: string | null
          id?: string
          metadata?: Json | null
          model_id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "assets_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "cbr_models"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_profile_members: {
        Row: {
          case_id: string
          id: string
          sub_profile_id: string
        }
        Insert: {
          case_id: string
          id?: string
          sub_profile_id: string
        }
        Update: {
          case_id?: string
          id?: string
          sub_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_profile_members_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_profile_members_sub_profile_id_fkey"
            columns: ["sub_profile_id"]
            isOneToOne: false
            referencedRelation: "sub_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_profile_values: {
        Row: {
          id: string
          normalized_value: number
          parameter_id: string
          sub_profile_id: string
        }
        Insert: {
          id?: string
          normalized_value: number
          parameter_id: string
          sub_profile_id: string
        }
        Update: {
          id?: string
          normalized_value?: number
          parameter_id?: string
          sub_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_profile_values_parameter_id_fkey"
            columns: ["parameter_id"]
            isOneToOne: false
            referencedRelation: "parameters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_profile_values_sub_profile_id_fkey"
            columns: ["sub_profile_id"]
            isOneToOne: false
            referencedRelation: "sub_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_profiles: {
        Row: {
          blend_weights: Json | null
          code: string
          created_at: string | null
          id: string
          is_dynamic: boolean | null
          label: string
          model_id: string
          source_user_input: Json | null
        }
        Insert: {
          blend_weights?: Json | null
          code: string
          created_at?: string | null
          id?: string
          is_dynamic?: boolean | null
          label: string
          model_id: string
          source_user_input?: Json | null
        }
        Update: {
          blend_weights?: Json | null
          code?: string
          created_at?: string | null
          id?: string
          is_dynamic?: boolean | null
          label?: string
          model_id?: string
          source_user_input?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "sub_profiles_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "cbr_models"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      parameter_type: "numeric" | "categorical" | "boolean"
      weight_method: "expert" | "ml_learned"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      parameter_type: ["numeric", "categorical", "boolean"],
      weight_method: ["expert", "ml_learned"],
    },
  },
} as const
