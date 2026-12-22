export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      lab_samples: {
        Row: {
          id: string;
          user_id: string;
          created_at: string;
          sample_id: string;
          batch_number: string | null;
          material: string;
          manufactured_on: string | null;
          expires_on: string | null;
          status: string;
        };
        Insert: {
          sample_id: string;
          batch_number?: string | null;
          material: string;
          manufactured_on?: string | null;
          expires_on?: string | null;
          status?: string;
        };
        Update: {
          material?: string;
          manufactured_on?: string | null;
          expires_on?: string | null;
          status?: string;
        };
        Relationships: [];
      };
      calculation_runs: {
        Row: {
          previous_run?: string | null;
          revision_reason?: string | null;
          id: string;
          created_at: string;
          user_id: string;
          analyst_name: string;
          sample_id: string;
          batch_number: string | null;
          calculator_id: string;
          method_title: string;
          method_reference: string;
          formula: string | null;
          inputs: Json;
          outputs: Json;
          verdicts: Json;
        };
        Insert: {
          previous_run?: string | null;
          revision_reason?: string | null;
          id: string;
          user_id: string;
          analyst_name: string;
          sample_id: string;
          batch_number: string | null;
          calculator_id: string;
          method_title: string;
          method_reference: string;
          formula: string | null;
          inputs: Json;
          outputs: Json;
          verdicts: Json;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      analyses: {
        Row: {
          calculator_id: string | null;
          created_at: string;
          file_name: string;
          id: string;
          mime_type: string | null;
          outputs: Json | null;
          status: string;
          storage_path: string;
          suggestions: Json;
          summary: string | null;
          updated_at: string;
          user_id: string;
          values: Json | null;
          verdicts: Json | null;
        };
        Insert: {
          calculator_id?: string | null;
          created_at?: string;
          file_name: string;
          id?: string;
          mime_type?: string | null;
          outputs?: Json | null;
          status?: string;
          storage_path: string;
          suggestions?: Json;
          summary?: string | null;
          updated_at?: string;
          user_id?: string;
          values?: Json | null;
          verdicts?: Json | null;
        };
        Update: {
          calculator_id?: string | null;
          created_at?: string;
          file_name?: string;
          id?: string;
          mime_type?: string | null;
          outputs?: Json | null;
          status?: string;
          storage_path?: string;
          suggestions?: Json;
          summary?: string | null;
          updated_at?: string;
          user_id?: string;
          values?: Json | null;
          verdicts?: Json | null;
        };
        Relationships: [];
      };
      analysis_revisions: {
        Row: {
          action: string;
          analysis_id: string;
          changed_at: string;
          changed_by: string | null;
          changed_fields: string[];
          id: string;
          prev_hash: string | null;
          revision: number;
          row_hash: string;
          snapshot: Json;
          user_id: string;
        };
        Insert: {
          action: string;
          analysis_id: string;
          changed_at?: string;
          changed_by?: string | null;
          changed_fields?: string[];
          id?: string;
          prev_hash?: string | null;
          revision: number;
          row_hash: string;
          snapshot: Json;
          user_id: string;
        };
        Update: {
          action?: string;
          analysis_id?: string;
          changed_at?: string;
          changed_by?: string | null;
          changed_fields?: string[];
          id?: string;
          prev_hash?: string | null;
          revision?: number;
          row_hash?: string;
          snapshot?: Json;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          job_title: string | null;
          organization: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          display_name?: string;
          id: string;
          job_title?: string | null;
          organization?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          job_title?: string | null;
          organization?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      trend_reviews: {
        Row: {
          analysis_ids: string[];
          created_at: string;
          id: string;
          report: Json;
          user_id: string;
        };
        Insert: {
          analysis_ids?: string[];
          created_at?: string;
          id?: string;
          report: Json;
          user_id?: string;
        };
        Update: {
          analysis_ids?: string[];
          created_at?: string;
          id?: string;
          report?: Json;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      lab_team: {
        Args: { op: string; target?: string; address?: string; level?: string; expected?: string };
        Returns: Json;
      };
      review_labels: { Args: Record<PropertyKey, never>; Returns: Json };
      lab_inbox: { Args: Record<PropertyKey, never>; Returns: Json };
      read_lab_notices: { Args: { notice_keys: string[] }; Returns: undefined };
      run_timeline: { Args: { selected_id: string }; Returns: Json };
      review_signature: {
        Args: {
          target: string;
          decision: string;
          signer?: string;
          reason?: string;
          attested?: boolean;
        };
        Returns: string;
      };
      review_action: {
        Args: { op: string; target?: string; person?: string; note?: string };
        Returns: Json;
      };
      verify_analysis_history: {
        Args: { p_analysis_id: string };
        Returns: {
          first_bad_revision: number | null;
          intact: boolean;
          revisions: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
