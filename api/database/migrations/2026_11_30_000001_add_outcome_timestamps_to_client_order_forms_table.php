<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const OUTCOMES = ['completed' => 'completed_at', 'cancelled' => 'cancelled_at'];

    public function up(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->timestamp('completed_at')->nullable()->after('ready_for_delivery_at');
            $table->timestamp('cancelled_at')->nullable()->after('completed_at');
        });

        foreach (self::OUTCOMES as $status => $column) {
            DB::table('client_order_forms')->where('order_status', $status)->update([$column => DB::raw('updated_at')]);
        }
    }

    public function down(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->dropColumn(array_values(self::OUTCOMES));
        });
    }
};
